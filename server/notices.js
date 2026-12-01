const maxAttachmentBytes = 2 * 1024 * 1024
const maxEncodedLength = 4 * Math.ceil(maxAttachmentBytes / 3)

function isValidFilename(filename) {
  if (!filename || filename.length > 255 || filename === '.' || filename === '..') return false
  if (filename.includes('/') || filename.includes('\\')) return false

  for (const character of filename) {
    const code = character.charCodeAt(0)
    if (code < 32 || code === 127) return false
  }
  return true
}

export function createNoticeHandlers(db, rooms) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,author TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);' +
      'CREATE TABLE IF NOT EXISTS notice_attachments(notice_id INTEGER PRIMARY KEY REFERENCES notices(id) ON DELETE CASCADE,filename TEXT NOT NULL,content BLOB NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS notice_audiences(notice_id INTEGER PRIMARY KEY REFERENCES notices(id) ON DELETE CASCADE,room TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS notice_owners(notice_id INTEGER PRIMARY KEY REFERENCES notices(id) ON DELETE CASCADE,account_id TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS notice_id_sequence(singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_id INTEGER NOT NULL);' +
      // Start above the old IDs, including those for notices already deleted.
      'INSERT OR IGNORE INTO notice_id_sequence SELECT 1, MAX(COALESCE(MAX(id),0), unixepoch()*1000) FROM notices;',
  )

  const noticeDetails =
    'SELECT n.*, a.filename, audience.room, owner.account_id FROM notices n' +
    ' LEFT JOIN notice_attachments a ON a.notice_id=n.id' +
    ' LEFT JOIN notice_audiences audience ON audience.notice_id=n.id' +
    ' LEFT JOIN notice_owners owner ON owner.notice_id=n.id'
  const visibleTo = '(audience.room IS NULL OR audience.room=? OR audience.room LIKE ? OR ?=1)'
  const listNotices = db.prepare(noticeDetails + ' WHERE ' + visibleTo + ' ORDER BY n.id DESC')
  const findNotice = db.prepare(noticeDetails + ' WHERE n.id=?')
  const findAttachment = db.prepare(
    'SELECT a.filename,a.content FROM notice_attachments a' +
      ' LEFT JOIN notice_audiences audience ON audience.notice_id=a.notice_id' +
      ' WHERE a.notice_id=? AND ' +
      visibleTo,
  )
  const nextNoticeId = db.prepare(
    'UPDATE notice_id_sequence SET last_id=last_id+1 WHERE singleton=1 RETURNING last_id',
  )
  const insertNotice = db.prepare('INSERT INTO notices(id,title,body,author) VALUES(?,?,?,?)')
  const insertAttachment = db.prepare(
    'INSERT INTO notice_attachments(notice_id,filename,content) VALUES(?,?,?)',
  )
  const insertAudience = db.prepare('INSERT INTO notice_audiences(notice_id,room) VALUES(?,?)')

  const insertOwner = db.prepare('INSERT INTO notice_owners(notice_id,account_id) VALUES(?,?)')
  const deleteNotice = db.prepare('DELETE FROM notices WHERE id=?')

  function mayDelete(notice, user) {
    if (user?.role === 'principal') return true
    if (user?.role !== 'teacher') return false
    // Older notices recorded the authenticated author's display name only.
    return notice.account_id === null
      ? notice.author === (user.name || user.id)
      : notice.account_id === user.id
  }

  function publicNotice({ account_id, ...notice }, user) {
    return { ...notice, canDelete: mayDelete({ ...notice, account_id }, user) }
  }

  function viewerScope(user) {
    const room = user?.role === 'student' ? user.room : null
    const department = user?.role === 'teacher' && user.department ? user.department + '-%' : null
    return [room, department, Number(user?.role === 'principal')]
  }

  return {
    list(req, res) {
      res
        .set('Cache-Control', 'private, no-store')
        .json(
          listNotices.all(...viewerScope(req.user)).map((notice) => publicNotice(notice, req.user)),
        )
    },
    download(req, res) {
      res.set('Cache-Control', 'private, no-store')
      const attachment = findAttachment.get(req.params.id, ...viewerScope(req.user))
      if (!attachment) return res.sendStatus(404)
      res
        .attachment(attachment.filename)
        .type('application/octet-stream')
        .set('X-Content-Type-Options', 'nosniff')
        .send(Buffer.from(attachment.content))
    },
    remove(req, res) {
      if (!req.staff) return res.sendStatus(403)
      const notice = findNotice.get(req.params.id)
      if (!notice) return res.sendStatus(204)
      if (!mayDelete(notice, req.user))
        return res.status(403).json({ error: 'You can only delete notices you published.' })

      db.exec('BEGIN')
      try {
        deleteNotice.run(notice.id)
        db.prepare('INSERT INTO teacher_activity(department,actor,message) VALUES(?,?,?)').run(
          req.user.department || 'College',
          req.user.id,
          'Deleted notice · ' + notice.title,
        )
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      res.sendStatus(204)
    },
    publish(req, res) {
      if (!req.staff) return res.sendStatus(403)
      const { title, body, attachment, audience = 'all' } = req.body || {}
      if (
        typeof title !== 'string' ||
        !title.trim() ||
        title.length > 160 ||
        typeof body !== 'string' ||
        !body.trim() ||
        body.length > 8000
      ) {
        return res.status(400).json({ error: 'Enter a title and notice text within the limits.' })
      }

      if (audience !== 'all' && !rooms.includes(audience)) {
        return res.status(400).json({ error: 'Choose a valid notice audience.' })
      }
      if (
        audience !== 'all' &&
        req.user.role !== 'principal' &&
        audience.split('-')[0] !== req.user.department
      ) {
        return res.status(403).json({ error: 'Choose a semester in your department.' })
      }

      let filename, content
      if (attachment !== undefined) {
        const { name, data } = attachment || {}
        filename = typeof name === 'string' ? name.trim() : ''
        if (!isValidFilename(filename) || typeof data !== 'string') {
          return res.status(400).json({ error: 'Choose a file with a valid filename.' })
        }
        if (data.length > maxEncodedLength) {
          return res.status(413).json({ error: 'Attachments must be 2 MB or smaller.' })
        }
        content = Buffer.from(data, 'base64')
        if (!content.length || content.toString('base64') !== data) {
          return res.status(400).json({ error: 'Choose a valid, nonempty attachment.' })
        }
        if (content.length > maxAttachmentBytes) {
          return res.status(413).json({ error: 'Attachments must be 2 MB or smaller.' })
        }
      }

      let id
      db.exec('BEGIN')
      try {
        id = nextNoticeId.get().last_id
        insertNotice.run(id, title.trim(), body.trim(), req.user.name || req.user.id)
        if (audience !== 'all') insertAudience.run(id, audience)
        insertOwner.run(id, req.user.id)
        if (content) insertAttachment.run(id, filename, content)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      res.status(201).json(publicNotice(findNotice.get(id), req.user))
    },
  }
}

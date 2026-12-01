function validCalendarDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const parsed = new Date(day + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day
}

export function registerClassroomRoutes(app, db, rooms, students) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, room TEXT, author TEXT, kind TEXT, subject TEXT, body TEXT, filename TEXT, file BLOB, date TEXT DEFAULT CURRENT_TIMESTAMP);' +
      'CREATE TABLE IF NOT EXISTS marks(room TEXT, student TEXT, day TEXT, subject TEXT, status TEXT, PRIMARY KEY(room,student,day,subject));',
  )

  // Check classroom membership once for all routes below.
  app.use('/api/rooms/:room', (req, res, next) => {
    if (
      !rooms.includes(req.params.room) ||
      !(
        req.user.role === 'principal' ||
        (req.staff && req.params.room.split('-')[0] === req.user.department) ||
        req.user.room === req.params.room
      )
    )
      return res.status(403).json({ error: 'This classroom is restricted to its members.' })
    next()
  })
  db.exec(`CREATE TABLE IF NOT EXISTS attendance_subjects(room TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(room,name));
 INSERT OR IGNORE INTO attendance_subjects SELECT DISTINCT room,subject FROM marks;`)
  app.post('/api/rooms/:room/subjects', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const name = typeof req.body.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : ''
    if (!name || name.length > 100)
      return res.status(400).json({ error: 'Enter a subject name of 1 to 100 characters.' })
    const result = db
      .prepare(
        'INSERT INTO attendance_subjects SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM attendance_subjects WHERE room=? AND name=? COLLATE NOCASE)',
      )
      .run(req.params.room, name, req.params.room, name)
    if (!result.changes)
      return res.status(409).json({ error: 'This subject already exists in this classroom.' })
    res.status(201).json({ name })
  })
  db.exec(
    'CREATE TABLE IF NOT EXISTS terms(room TEXT,start TEXT,finish TEXT,closed INTEGER DEFAULT 0,PRIMARY KEY(room,start))',
  )
  db.exec(`
 CREATE TABLE IF NOT EXISTS term_roll(room TEXT,start TEXT,student TEXT,PRIMARY KEY(room,start,student));
 CREATE TABLE IF NOT EXISTS promotion_runs(room TEXT,start TEXT,PRIMARY KEY(room,start));
 CREATE TRIGGER IF NOT EXISTS snapshot_closed_term AFTER UPDATE OF closed ON terms WHEN NEW.closed=1 AND OLD.closed=0 BEGIN
 INSERT OR IGNORE INTO term_roll SELECT NEW.room,NEW.start,id FROM students WHERE approved=1 AND room=NEW.room;
 END;
`)
  if (!db.prepare("SELECT 1 FROM migrations WHERE name='closed-rolls'").get()) {
    db.exec(
      "BEGIN; INSERT OR IGNORE INTO term_roll SELECT t.room,t.start,s.id FROM terms t JOIN students s ON t.room=s.room WHERE t.closed=1 AND s.approved=1; INSERT OR IGNORE INTO term_roll SELECT t.room,t.start,m.student FROM terms t JOIN marks m ON t.room=m.room AND m.day BETWEEN t.start AND t.finish WHERE t.closed=1; INSERT INTO migrations VALUES('closed-rolls'); COMMIT",
    )
  }
  app.post('/api/rooms/:room/promote', (req, res) => {
    const room = req.params.room,
      [dept, num] = room.split('-'),
      { start, selected } = req.body
    if (!req.staff || (req.user.role !== 'principal' && req.user.department !== dept))
      return res.sendStatus(403)
    if (
      Number(num) >= 6 ||
      !Array.isArray(selected) ||
      selected.length === 0 ||
      !selected.every((id) => typeof id === 'string') ||
      new Set(selected).size !== selected.length
    )
      return res.status(400).json({ error: 'Choose at least one eligible student to promote.' })
    db.exec('BEGIN IMMEDIATE')
    try {
      const term = db
        .prepare('SELECT * FROM terms WHERE room=? ORDER BY start DESC LIMIT 1')
        .get(room)
      if (
        !term?.closed ||
        term.start !== start ||
        db.prepare('SELECT 1 FROM promotion_runs WHERE room=? AND start=?').get(room, start)
      )
        throw Error('Refresh and select the latest ended semester.')
      for (const id of selected) {
        const changed = db
          .prepare(
            'UPDATE students SET room=? WHERE id=? AND room=? AND approved=1 AND EXISTS(SELECT 1 FROM term_roll WHERE room=? AND start=? AND student=?)',
          )
          .run(dept + '-' + (Number(num) + 1), id, room, room, start, id)
        if (!changed.changes) throw Error('The roster changed. Refresh before promoting.')
      }
      db.prepare('INSERT INTO promotion_runs VALUES(?,?)').run(room, start)
      db.exec('COMMIT')
      res.json({ count: selected.length })
    } catch (error) {
      db.exec('ROLLBACK')
      res.status(409).json({ error: error.message })
    }
  })
  app.post('/api/rooms/:room/terms', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const room = req.params.room,
      { action, start } = req.body
    if (action === 'end') {
      const result = db
        .prepare('UPDATE terms SET closed=1 WHERE room=? AND start=? AND closed=0')
        .run(room, start)
      if (!result.changes)
        return res.status(409).json({ error: 'Refresh to view the current semester.' })
    } else {
      if (action !== 'start' || !validCalendarDay(start))
        return res.status(400).json({ error: 'Choose a valid start date.' })
      const finish = db
        .prepare("SELECT date(?, '+6 months','floor','-1 day') AS day")
        .get(start).day
      if (
        db
          .prepare('SELECT 1 FROM terms WHERE room=? AND (closed=0 OR (start<=? AND finish>=?))')
          .get(room, finish, start)
      )
        return res
          .status(409)
          .json({ error: 'End the open semester and choose dates outside existing semesters.' })
      db.prepare('INSERT INTO terms(room,start,finish) VALUES(?,?,?)').run(room, start, finish)
    }
    res.json({ ok: true })
  })
  app.get('/api/rooms/:room', (req, res) => {
    const room = req.params.room
    res.json({
      subjects: db
        .prepare('SELECT name FROM attendance_subjects WHERE room=? ORDER BY name COLLATE NOCASE')
        .all(room)
        .map((s) => s.name),
      roll: db
        .prepare(
          'SELECT r.start,r.student AS id,NULLIF(s.name,s.id) AS name FROM term_roll r LEFT JOIN students s ON s.id=r.student WHERE r.room=? AND (?=1 OR r.student=?)',
        )
        .all(room, Number(req.staff), req.user.id),
      promotions: db.prepare('SELECT start FROM promotion_runs WHERE room=?').all(room),
      terms: db.prepare('SELECT * FROM terms WHERE room=? ORDER BY start DESC').all(room),
      posts: db
        .prepare(
          'SELECT id,author,kind,subject,body,filename,date FROM posts WHERE room=? ORDER BY id DESC',
        )
        .all(room),
      roster: students().filter((u) => u.room === room && (req.staff || u.id === req.user.id)),
      marks: db
        .prepare('SELECT * FROM marks WHERE room=? AND (student=? OR ?=1) ORDER BY day DESC')
        .all(room, req.user.id, Number(req.staff)),
    })
  })
  app.post('/api/rooms/:room/posts', (req, res) => {
    const { kind, subject, body, filename, data } = req.body
    if (
      !['Message', 'Task'].includes(kind) ||
      !body?.trim() ||
      !subject?.trim() ||
      ((kind === 'Task' || data || filename) && !req.staff)
    )
      return res.status(400).json({ error: 'Choose a subject and enter a message.' })
    const file = data ? Buffer.from(data, 'base64') : null
    if (file?.length > 2 * 1024 * 1024)
      return res.status(400).json({ error: 'Choose a file under 2 MB.' })
    db.prepare(
      'INSERT INTO posts(room,author,kind,subject,body,filename,file) VALUES(?,?,?,?,?,?,?)',
    ).run(
      req.params.room,
      req.user.role === 'student' ? req.user.id : req.user.name,
      kind,
      subject.trim(),
      body.trim(),
      file ? filename : null,
      file,
    )
    res.json({ ok: true })
  })
  app.get('/api/rooms/:room/files/:id', (req, res) => {
    const row = db
      .prepare('SELECT file,filename FROM posts WHERE room=? AND id=?')
      .get(req.params.room, req.params.id)
    if (!row?.file) return res.sendStatus(404)
    res.attachment(row.filename).type('application/octet-stream').send(Buffer.from(row.file))
  })
  app.post('/api/rooms/:room/marks', (req, res) => {
    const { student, day, subject, status } = req.body
    if (!req.staff) return res.sendStatus(403)
    if (
      !students().some((u) => u.room === req.params.room && u.id === student) ||
      !validCalendarDay(day) ||
      typeof subject !== 'string' ||
      !subject.trim() ||
      !['Present', 'Absent'].includes(status)
    )
      return res.status(400).json({ error: 'Invalid attendance entry.' })
    if (
      !db
        .prepare('SELECT 1 FROM terms WHERE room=? AND closed=0 AND start<=? AND finish>=?')
        .get(req.params.room, day, day)
    )
      return res
        .status(409)
        .json({ error: 'Start a semester or select a day in the open semester.' })
    if (
      !db
        .prepare('SELECT 1 FROM attendance_subjects WHERE room=? AND name=?')
        .get(req.params.room, subject.trim())
    )
      return res.status(400).json({ error: 'Choose a saved attendance subject.' })
    db.prepare('INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?)').run(
      req.params.room,
      student,
      day,
      subject.trim(),
      status,
    )
    res.json({ ok: true })
  })
}

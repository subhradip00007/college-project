import { registerClassroomRoutes } from './classroom.js'
import { registerLibraryRoutes } from './library.js'
import { createNoticeHandlers } from './notices.js'

import { accounts, staffRoutes } from './accounts.js'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'

const app = express()
if (process.env.TRUST_LOOPBACK_PROXY === '1') app.set('trust proxy', 'loopback')
const testPreview = process.env.PORTAL_TEST_MODE === '1'
if (testPreview && process.env.NODE_ENV === 'production')
  throw new Error('The test preview cannot run in production.')
if (testPreview && (!process.env.PORTAL_DB || !process.env.STAFF_FILE))
  throw new Error('The test preview requires separate database and staff files.')
const cookieName = testPreview ? 'college_role_test' : 'portal'
const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
}
const sessionLifetime = 8 * 60 * 60_000
const db = new DatabaseSync(
  process.env.PORTAL_DB || fileURLToPath(new URL('./portal.sqlite', import.meta.url)),
)
db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)')
const rooms = ['CST', 'ME', 'CHE'].flatMap((p) =>
  Array.from({ length: 6 }, (_, i) => p + '-' + (i + 1)),
)

const sessions = new Map()
const expireSessions = setInterval(() => {
  const now = Date.now()
  for (const [token, session] of sessions) if (session.expires <= now) sessions.delete(token)
}, 60_000)
expireSessions.unref()
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  next()
})
app.use(express.json({ limit: '3mb' }))
app.use('/api', (req, res, next) => {
  if (
    req.method === 'POST' &&
    (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
  ) {
    return res.status(400).json({ error: 'Send a JSON object with the request.' })
  }
  next()
})
const notices = createNoticeHandlers(db, rooms)
app.get('/api/health', (_, res) => res.json({ status: 'ok' }))
function startSession(res, user) {
  const token = randomBytes(32).toString('hex')
  sessions.set(token, { user, expires: Date.now() + sessionLifetime })
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionLifetime }).json(user)
}
const students = accounts(app, db, rooms, startSession, (id) => {
  for (const [key, session] of sessions) if (session.user.id === id) sessions.delete(key)
})
function loadSession(req) {
  const token = (req.headers.cookie || '').match(
    new RegExp('(?:^|; )' + cookieName + '=([a-f0-9]+)'),
  )?.[1]
  const session = sessions.get(token)
  if (!session) return 'Please sign in.'
  if (session.expires <= Date.now()) {
    sessions.delete(token)
    return 'Please sign in.'
  }
  if (session.user.role === 'student') {
    const enrollment = db
      .prepare('SELECT room FROM students WHERE id=? AND approved=1')
      .get(session.user.id)
    if (!enrollment) {
      sessions.delete(token)
      return 'Student account is no longer active.'
    }
    session.user.room = enrollment.room
  }
  if (session.user.assigned) {
    const assignment = db
      .prepare('SELECT department FROM assigned_teachers WHERE id=?')
      .get(session.user.id)
    if (!assignment) {
      sessions.delete(token)
      return 'Teacher account is no longer active.'
    }
    session.user.department = assignment.department
  }
  req.staff = ['teacher', 'principal'].includes(session.user.role)
  req.user = session.user
  req.token = token
}

function loadNoticeViewer(req, _res, next) {
  loadSession(req)
  next()
}
// Public notices allow guests. Other API routes below require sign-in.
app.get('/api/notices', loadNoticeViewer, notices.list)
app.get('/api/notices/:id/attachment', loadNoticeViewer, notices.download)

app.use('/api', (req, res, next) => {
  const reason = loadSession(req)
  if (reason) return res.status(401).json({ error: reason })
  next()
})
db.exec(
  'CREATE TABLE IF NOT EXISTS teacher_activity(id INTEGER PRIMARY KEY, department TEXT, actor TEXT, message TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)',
)
app.get('/api/activity', (req, res) => {
  if (!req.staff) return res.sendStatus(403)
  res.json(
    db
      .prepare(
        'SELECT id,actor,message,created FROM teacher_activity WHERE (?=1 OR department=?) ORDER BY id DESC LIMIT 200',
      )
      .all(Number(req.user.role === 'principal'), req.user.department || ''),
  )
})

app.use('/api', (req, res, next) => {
  if (!req.staff || req.method !== 'POST') return next()
  const parts = req.path.split('/').filter(Boolean)
  const body = req.body || {}
  let message
  if (parts[0] === 'directory')
    message =
      (parts[1] === 'delete-student' ? 'Deleted student · ' : 'Issued recovery code · ') + body.id
  if (parts[0] === 'notices') message = 'Published notice · ' + body.title
  if (parts[0] === 'books') {
    const name = parts[1]
      ? db.prepare('SELECT title FROM books WHERE id=?').get(parts[1])?.title
      : body.title
    const borrower = parts[1]
      ? db.prepare('SELECT student FROM loans WHERE book=?').get(parts[1])?.student
      : null
    message = parts[1]
      ? 'Library · ' + body.action + ' · ' + name + ' (#' + parts[1] + ')'
      : 'Added library copy · ' + name
    if (body.status) message += ' · ' + body.status
    if (body.student || borrower) message += ' · ' + (body.student || borrower)
  } else if (parts[0] === 'registrations')
    message =
      (parts[1] === 'enrollment-code' ? 'Issued enrollment code · ' : 'Approved registration · ') +
      body.id
  else if (parts[0] === 'rooms') {
    const descriptions = {
      subjects: 'Added attendance subject · ' + body.name,
      marks: 'Marked ' + body.student + ' ' + body.status + ' · ' + body.subject + ' · ' + body.day,
      posts:
        'Posted ' + body.kind + ' · ' + body.subject + (body.filename ? ' · Attached a file' : ''),
      terms: (body.action === 'start' ? 'Started' : 'Ended') + ' semester · ' + body.start,
      promote: 'Promoted ' + (body.selected?.length || 0) + ' students',
    }
    if (descriptions[parts[2]]) message = parts[1] + ' · ' + descriptions[parts[2]]
  }
  if (message) {
    const json = res.json.bind(res)
    res.json = (value) => {
      if (res.statusCode < 300)
        db.prepare('INSERT INTO teacher_activity(department,actor,message) VALUES(?,?,?)').run(
          req.user.department || (parts[0] === 'rooms' ? parts[1].split('-')[0] : 'College'),
          req.user.id,
          message,
        )
      return json(value)
    }
  }
  next()
})
app.post('/api/notices', notices.publish)
app.delete('/api/notices/:id', notices.remove)
staffRoutes(app, db, students, rooms)
app.post('/api/logout', (req, res) => {
  sessions.delete(req.token)
  res.clearCookie(cookieName, cookieOptions).json({ ok: true })
})
app.get('/api/me', (req, res) => res.json(req.user))
registerClassroomRoutes(app, db, rooms, students)
registerLibraryRoutes(app, db, students)

app.use('/api', (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.too.large')
    return res.status(413).json({ error: 'The request is too large.' })
  if (error.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Send a valid JSON object.' })
  if (error.status === 429)
    return res.set('Retry-After', '5').status(429).json({ error: error.message })
  console.error('Portal request failed:', error.code || error.name)
  res.status(500).json({ error: 'The request could not be completed. Try again.' })
})
app.use(express.static(resolve('dist')))
app.listen(
  process.env.PORT || 3000,
  testPreview ? '127.0.0.1' : process.env.HOST || '127.0.0.1',
  () => console.log('College portal listening on localhost'),
)

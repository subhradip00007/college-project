import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import {
  createPasswordHash,
  matchesConfiguredPassword,
  matchesPassword,
  rateLimit,
  tokenDigest,
} from './auth-utils.js'

const normalize = (id) => (typeof id === 'string' ? id.trim().toLowerCase() : '')
const studentIdValid = (id) =>
  /^[a-z0-9][a-z0-9/-]{2,39}$/.test(id) &&
  !/^(?:staff-|teacher-|(?:cst|me|che)-[1-6]-[ab]$)/.test(id) &&
  !['principal', 'teacher', 'librarian'].includes(id)
const passwordValid = (password) =>
  typeof password === 'string' && password.length >= 8 && password.length <= 128
const invalidEnrollment =
  'Use the enrollment code issued for your registration number, department, and semester.'

export function prepareAccountTables(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY,name TEXT NOT NULL,room TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS assigned_teachers(id TEXT PRIMARY KEY,department TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS enrollment_codes(id TEXT PRIMARY KEY,room TEXT NOT NULL,hash TEXT NOT NULL,expires INTEGER NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS verified_registrations(id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE);' +
      'CREATE TABLE IF NOT EXISTS reset_codes(id TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL,expires INTEGER NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS legacy_teacher_passwords(id TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL)',
  )
}

export function accounts(app, db, rooms, startSession, revoke) {
  prepareAccountTables(db)
  const departments = [...new Set(rooms.map((room) => room.split('-')[0]))]
  const staffFile =
    process.env.STAFF_FILE || new URL('./department-credentials.local', import.meta.url)
  try {
    const passwords = Object.fromEntries(
      departments.map((d) => [d, randomBytes(14).toString('base64url')]),
    )
    writeFileSync(staffFile, JSON.stringify(passwords, null, 2), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const passwords = JSON.parse(readFileSync(staffFile, 'utf8'))
  const teachers = new Map(departments.map((d) => ['teacher-' + d.toLowerCase(), d]))
  db.exec('BEGIN IMMEDIATE')
  try {
    if (!db.prepare("SELECT 1 FROM migrations WHERE name='retire-sample-students'").get()) {
      const remove = db.prepare('DELETE FROM students WHERE id=?')
      for (const room of rooms)
        for (const suffix of ['a', 'b']) remove.run(room.toLowerCase() + '-' + suffix)
      db.prepare('INSERT INTO migrations VALUES(?)').run('retire-sample-students')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }

  const keyFile =
    process.env.PRINCIPAL_FILE ||
    (process.env.STAFF_FILE
      ? process.env.STAFF_FILE + '.principal.local'
      : new URL('./principal-password.local', import.meta.url))
  const configuredPassword = process.env.PRINCIPAL_PASSWORD
  if (!configuredPassword) {
    try {
      writeFileSync(keyFile, randomBytes(20).toString('base64url'), { flag: 'wx', mode: 0o600 })
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
    }
  }
  const principalPassword = configuredPassword || readFileSync(keyFile, 'utf8').trim()
  if (process.env.NODE_ENV === 'production') {
    const minimumLength = configuredPassword ? 11 : 12
    if (principalPassword.length < minimumLength || principalPassword.length > 128) {
      throw new Error(
        'Set PRINCIPAL_PASSWORD to a unique password of 11 to 128 characters in the hosting environment.',
      )
    }
  }

  const publicAuthLimit = rateLimit({ limit: 60, windowMs: 60_000, key: (req) => req.ip })
  const accountLimit = rateLimit({
    limit: 12,
    windowMs: 15 * 60_000,
    key: (req) => req.ip + '|' + normalize(req.body.id).slice(0, 40),
  })

  app.post('/api/recover', publicAuthLimit, accountLimit, async (req, res) => {
    const id = normalize(req.body.id),
      { code, password } = req.body
    if (!passwordValid(password) || typeof code !== 'string' || !code.trim() || code.length > 100)
      return res
        .status(400)
        .json({ error: 'Enter the recovery code and a password of 8–128 characters.' })
    const invalid = () => res.status(400).json({ error: 'Invalid or expired recovery code.' })
    const ticket = db
      .prepare('SELECT * FROM reset_codes WHERE id=? AND expires>?')
      .get(id, Date.now())
    if (!ticket || !(await matchesPassword(code.trim(), ticket))) return invalid()
    const { salt, hash } = await createPasswordHash(password)
    db.exec('BEGIN IMMEDIATE')
    try {
      const used = db
        .prepare('DELETE FROM reset_codes WHERE id=? AND hash=? AND expires>?')
        .run(id, ticket.hash, Date.now())
      if (!used.changes) {
        db.exec('ROLLBACK')
        return invalid()
      }
      if (teachers.has(id))
        db.prepare('INSERT OR REPLACE INTO legacy_teacher_passwords VALUES(?,?,?)').run(
          id,
          salt,
          hash,
        )
      else if (
        !db.prepare('UPDATE assigned_teachers SET salt=?,hash=? WHERE id=?').run(salt, hash, id)
          .changes
      ) {
        const changed = db
          .prepare('UPDATE students SET salt=?,hash=? WHERE id=? AND approved>=0')
          .run(salt, hash, id)
        if (!changed.changes) {
          db.exec('ROLLBACK')
          return invalid()
        }
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    revoke(id)
    res.json({ ok: true })
  })

  const students = () =>
    db
      .prepare(
        "SELECT id,NULLIF(name,id) AS name,room,'student' role FROM students WHERE approved=1 ORDER BY id",
      )
      .all()
  const enrollmentMatches = 'id=? AND room=? AND hash=? AND expires>?'
  const findCode = db.prepare('SELECT 1 FROM enrollment_codes WHERE ' + enrollmentMatches)
  const useCode = db.prepare('DELETE FROM enrollment_codes WHERE ' + enrollmentMatches)
  const apply = db.prepare(
    'INSERT INTO students(id,name,room,salt,hash) VALUES(?,?,?,?,?)' +
      ' ON CONFLICT(id) DO UPDATE SET name=excluded.name,room=excluded.room,salt=excluded.salt,hash=excluded.hash' +
      ' WHERE students.approved=0 AND NOT EXISTS(SELECT 1 FROM verified_registrations WHERE id=students.id)',
  )
  const verify = db.prepare('INSERT INTO verified_registrations(id) VALUES(?)')

  app.post('/api/register', publicAuthLimit, accountLimit, async (req, res) => {
    const { room, password, name = '', enrollmentCode } = req.body
    const id = normalize(req.body.id)
    if (typeof name !== 'string' || name.trim().length > 100)
      return res.status(400).json({ error: 'Enter a name of up to 100 characters.' })
    if (!studentIdValid(id) || !rooms.includes(room) || !passwordValid(password)) {
      return res.status(400).json({
        error: 'Enter a valid registration number, semester and password (8–128 characters).',
      })
    }
    if (typeof enrollmentCode !== 'string' || enrollmentCode.length > 100)
      return res.status(400).json({ error: invalidEnrollment })
    const digest = tokenDigest(enrollmentCode.trim())
    if (!findCode.get(id, room, digest, Date.now()))
      return res.status(400).json({ error: invalidEnrollment })
    const { salt, hash } = await createPasswordHash(password)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!useCode.run(id, room, digest, Date.now()).changes) {
        db.exec('ROLLBACK')
        return res.status(400).json({ error: invalidEnrollment })
      }
      if (!apply.run(id, name.trim(), room, salt, hash).changes) {
        db.exec('ROLLBACK')
        return res.status(409).json({
          error: 'This registration number already has an account or verified application.',
        })
      }
      verify.run(id)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.status(201).json({ ok: true })
  })

  const assignedById = db.prepare('SELECT * FROM assigned_teachers WHERE id=?')
  const overrideById = db.prepare('SELECT * FROM legacy_teacher_passwords WHERE id=?')
  const studentById = db.prepare('SELECT * FROM students WHERE id=? AND approved>=0')

  app.post('/api/login', publicAuthLimit, accountLimit, async (req, res) => {
    const id = normalize(req.body.id),
      password = req.body.password
    const deny = () => res.status(401).json({ error: 'Incorrect account or password.' })
    if (
      !id ||
      id.length > 41 ||
      typeof password !== 'string' ||
      !password ||
      password.length > 128
    ) {
      return res.status(400).json({ error: 'Enter a valid account ID and password.' })
    }
    if (id === 'principal') {
      if (!matchesConfiguredPassword(password, principalPassword)) return deny()
      return startSession(res, { id, role: 'principal', name: 'Principal' })
    }
    const assigned = assignedById.get(id)
    if (assigned) {
      if (!(await matchesPassword(password, assigned))) return deny()
      const current = assignedById.get(id)
      if (!current || current.hash !== assigned.hash) return deny()
      return startSession(res, {
        id,
        name: id,
        role: 'teacher',
        department: current.department,
        assigned: true,
      })
    }
    if (teachers.has(id)) {
      const department = teachers.get(id)
      const override = overrideById.get(id)
      if (override) {
        if (
          !(await matchesPassword(password, override)) ||
          overrideById.get(id)?.hash !== override.hash
        )
          return deny()
      } else if (
        !matchesConfiguredPassword(
          password,
          process.env[department + '_TEACHER_PASSWORD'] || passwords[department],
        )
      ) {
        return deny()
      }
      return startSession(res, { id, name: department + ' teacher', role: 'teacher', department })
    }
    const row = studentById.get(id)
    if (!row || !(await matchesPassword(password, row))) return deny()
    const current = studentById.get(id)
    if (!current || current.hash !== row.hash) return deny()
    if (!current.approved)
      return res.status(403).json({ error: 'Your registration is waiting for teacher approval.' })
    startSession(res, { id, room: current.room, role: 'student' })
  })
  return students
}
export function staffRoutes(app, db, students, rooms) {
  function directory(user) {
    const rows = db
      .prepare(
        "SELECT id,room AS groupName,'Student' AS kind,approved FROM students WHERE approved>=0 AND (?=1 OR room LIKE ?) ORDER BY room,id",
      )
      .all(Number(user.role === 'principal'), (user.department || '') + '-%')
    if (user.role === 'principal') {
      rows.push(
        ...db
          .prepare(
            "SELECT id,department AS groupName,'Teacher' AS kind,1 AS approved FROM assigned_teachers ORDER BY department,id",
          )
          .all(),
      )
      for (const d of ['CST', 'ME', 'CHE'])
        rows.push({ id: 'teacher-' + d.toLowerCase(), groupName: d, kind: 'Teacher', approved: 1 })
    }
    return rows
  }
  app.get('/api/directory', (req, res) =>
    req.staff ? res.json(directory(req.user)) : res.sendStatus(403),
  )
  app.post('/api/directory/delete-student', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const id = req.body.id
    if (typeof id !== 'string') return res.sendStatus(400)
    const student = db.prepare('SELECT room FROM students WHERE id=? AND approved>=0').get(id)
    if (
      !student ||
      (req.user.role !== 'principal' && student.room.split('-')[0] !== req.user.department)
    )
      return res.sendStatus(404)
    if (db.prepare("SELECT 1 FROM loans WHERE student=? AND status='Issued'").get(id))
      return res
        .status(409)
        .json({ error: 'Return this student’s issued books before deleting the account.' })
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare("UPDATE students SET approved=-1,salt='',hash='' WHERE id=?").run(id)
      db.prepare('DELETE FROM reset_codes WHERE id=?').run(id)
      db.prepare('DELETE FROM enrollment_codes WHERE id=?').run(id)
      db.prepare("DELETE FROM loans WHERE student=? AND status='Reserved'").run(id)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    res.json({ ok: true })
  })
  app.post('/api/directory/reset', async (req, res) => {
    if (!req.staff || !directory(req.user).some((row) => row.id === req.body.id))
      return res.sendStatus(403)
    const code = randomBytes(15).toString('base64url')
    const { salt, hash } = await createPasswordHash(code)
    if (!directory(req.user).some((row) => row.id === req.body.id)) return res.sendStatus(403)
    db.prepare('INSERT OR REPLACE INTO reset_codes VALUES(?,?,?,?)').run(
      req.body.id,
      salt,
      hash,
      Date.now() + 900000,
    )
    res.set('Cache-Control', 'no-store').json({ code })
  })
  app.use('/api/principal', (req, res, next) =>
    req.user.role === 'principal' ? next() : res.sendStatus(403),
  )
  app.get('/api/principal/teachers', (_req, res) =>
    res.json(
      db.prepare('SELECT id,department FROM assigned_teachers ORDER BY department,id').all(),
    ),
  )
  app.post('/api/principal/teachers', async (req, res) => {
    const { department, password, action } = req.body
    const id = String(req.body.id || '')
      .trim()
      .toLowerCase()
    if (!/^staff-[a-z0-9-]{1,35}$/.test(id) || !['CST', 'ME', 'CHE'].includes(department))
      return res
        .status(400)
        .json({ error: 'Use a teacher ID starting with staff- and a valid department.' })
    if (action === 'move') {
      if (
        !db.prepare('UPDATE assigned_teachers SET department=? WHERE id=?').run(department, id)
          .changes
      )
        return res.sendStatus(404)
    } else {
      if (typeof password !== 'string' || password.length < 8 || password.length > 128)
        return res.status(400).json({ error: 'Choose a password of 8–128 characters.' })
      if (db.prepare('SELECT 1 FROM students WHERE id=?').get(id))
        return res.status(409).json({ error: 'ID already in use.' })
      const { salt, hash } = await createPasswordHash(password)
      if (
        !db
          .prepare('INSERT OR IGNORE INTO assigned_teachers VALUES(?,?,?,?)')
          .run(id, department, salt, hash).changes
      )
        return res.status(409).json({ error: 'Teacher ID already exists.' })
    }
    res.json({ ok: true })
  })
  const approvalScope = (user) => (user.role === 'principal' ? '%' : user.department + '-%')
  app.post('/api/registrations/enrollment-code', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const id = normalize(req.body.id),
      { room } = req.body
    if (!studentIdValid(id) || !rooms.includes(room))
      return res
        .status(400)
        .json({ error: 'Enter a valid student registration number and semester.' })
    if (req.user.role !== 'principal' && room.split('-')[0] !== req.user.department)
      return res.sendStatus(403)
    const previous = db
      .prepare(
        'SELECT approved, EXISTS(SELECT 1 FROM verified_registrations v WHERE v.id=students.id) AS verified FROM students WHERE id=?',
      )
      .get(id)
    if (previous && (previous.approved !== 0 || previous.verified))
      return res
        .status(409)
        .json({ error: 'This registration number already has an account or verified application.' })
    const code = randomBytes(12).toString('base64url')
    const expires = Date.now() + 48 * 60 * 60_000
    const issue = db.prepare(
      'INSERT INTO enrollment_codes(id,room,hash,expires) VALUES(?,?,?,?)' +
        ' ON CONFLICT(id) DO UPDATE SET room=excluded.room,hash=excluded.hash,expires=excluded.expires' +
        ' WHERE enrollment_codes.room LIKE ? OR enrollment_codes.expires<=?',
    )
    if (
      !issue.run(id, room, tokenDigest(code), expires, approvalScope(req.user), Date.now()).changes
    ) {
      return res
        .status(409)
        .json({ error: 'A valid enrollment code is already assigned in another department.' })
    }
    res.status(201).json({ code, expires })
  })
  app.get('/api/registrations', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    res.json(
      db
        .prepare(
          'SELECT s.id,s.room,s.name, v.id IS NOT NULL AS verified FROM students s' +
            ' LEFT JOIN verified_registrations v ON v.id=s.id WHERE s.approved=0 AND s.room LIKE ? ORDER BY s.id',
        )
        .all(approvalScope(req.user)),
    )
  })
  app.post('/api/registrations/approve', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const id = normalize(req.body.id)
    const result = db
      .prepare(
        'UPDATE students SET approved=1 WHERE id=? AND approved=0 AND room LIKE ?' +
          ' AND EXISTS(SELECT 1 FROM verified_registrations WHERE id=students.id)',
      )
      .run(id, approvalScope(req.user))
    if (!result.changes)
      return res.status(409).json({
        error: 'Only a pending registration with a verified enrollment code can be approved.',
      })
    res.json({ ok: true })
  })
  app.get('/api/borrowers', (req, res) => (req.staff ? res.json(students()) : res.sendStatus(403)))
}

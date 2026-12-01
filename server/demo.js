import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { DatabaseSync } from 'node:sqlite'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { prepareAccountTables } from './accounts.js'
import { createPasswordHash } from './auth-utils.js'

if (process.env.NODE_ENV === 'production') {
  throw new Error('The demo is available for local development only.')
}

const projectFolder = new URL('../', import.meta.url)
const demoFolder = new URL('./demo.local/', import.meta.url)
const passwordFile = new URL('password', demoFolder)
const databaseFile = fileURLToPath(new URL('demo.sqlite', demoFolder))
const port = 3001
const departments = ['CST', 'ME', 'CHE']

async function promptForPassword() {
  if (!process.stdin.isTTY) {
    throw new Error('Run npm run demo in an interactive terminal to choose a password.')
  }

  // Hide the typed password while keeping the prompt visible.
  const mutedOutput = new Writable({
    write(_chunk, _encoding, done) {
      done()
    },
  })
  const input = createInterface({ input: process.stdin, output: mutedOutput, terminal: true })
  try {
    process.stdout.write('Choose a demo password (8–128 characters): ')
    const password = (await input.question('')).trim()
    process.stdout.write('\nConfirm your demo password: ')
    const confirmation = (await input.question('')).trim()
    if (password !== confirmation)
      throw new Error('The passwords did not match. Run the demo again.')
    return password
  } finally {
    input.close()
    process.stdout.write('\n')
  }
}

async function loadDemoPassword() {
  const saved = existsSync(passwordFile)
  const password = saved ? readFileSync(passwordFile, 'utf8').trim() : await promptForPassword()
  if (password.length < 8 || password.length > 128) {
    throw new Error('Choose a demo password of 8–128 characters.')
  }
  if (!saved) writeFileSync(passwordFile, password, { mode: 0o600, flag: 'wx' })
  return password
}

async function seedDemoAccounts(password) {
  const { salt, hash } = await createPasswordHash(password)
  const db = new DatabaseSync(databaseFile)
  try {
    prepareAccountTables(db)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        "INSERT INTO students(id,name,room,salt,hash,approved) VALUES('test-student','Sample Student','CST-5',?,?,1)" +
          ' ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,hash=excluded.hash,approved=1',
      ).run(salt, hash)
      const resetTeacher = db.prepare('DELETE FROM legacy_teacher_passwords WHERE id=?')
      const clearRecoveryCode = db.prepare('DELETE FROM reset_codes WHERE id=?')
      clearRecoveryCode.run('test-student')
      for (const department of departments) {
        const teacher = 'teacher-' + department.toLowerCase()
        resetTeacher.run(teacher)
        clearRecoveryCode.run(teacher)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}

if (!existsSync(new URL('dist/index.html', projectFolder))) {
  throw new Error('Run npm run build before starting the demo.')
}

mkdirSync(demoFolder, { recursive: true, mode: 0o700 })
const password = await loadDemoPassword()
await seedDemoAccounts(password)

process.env.PORTAL_TEST_MODE = '1'
process.env.PORTAL_DB = databaseFile
process.env.STAFF_FILE = fileURLToPath(new URL('staff.local', demoFolder))
process.env.PRINCIPAL_PASSWORD = password
process.env.PORT = String(port)
for (const department of departments) {
  process.env[department + '_TEACHER_PASSWORD'] = password
}

await import('./index.js')
console.log('Demo portal: http://localhost:' + port)

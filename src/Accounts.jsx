import { useEffect, useState } from 'react'
export function Login({ role, done, close, api, rooms }) {
  const staff = role === 'teacher' || role === 'principal'
  const [type, setType] = useState(staff ? role : 'student'),
    [register, setRegister] = useState(false),
    [message, setMessage] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [recover, setRecover] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const f = e.currentTarget,
      fields = Object.fromEntries(new FormData(f))
    try {
      if (recover) {
        await api('recover', { ...fields, id: type === 'teacher' ? fields.teacher : fields.id })
        setRecover(false)
        f.reset()
        setMessage('Password changed. Sign in with your new password.')
        return
      }
      if (register && type === 'student') {
        await api('register', fields)
        setRegister(false)
        f.reset()
        setMessage('Application saved. Sign in after a teacher approves your registration.')
      } else
        done(
          await api('login', {
            id: type === 'teacher' ? fields.teacher : type === 'student' ? fields.id : type,
            password: fields.password,
          }),
        )
    } catch (err) {
      setMessage(err.message)
    }
  }
  return (
    <main className="narrow">
      <button className="light" onClick={close}>
        Back to college
      </button>
      <h1>
        {register
          ? 'Student registration'
          : type === 'student'
            ? 'Student sign in'
            : type === 'principal'
              ? 'Principal sign in'
              : 'Teacher sign in'}
      </h1>
      <form onSubmit={submit}>
        {staff && (
          <label>
            Staff account type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value)
                setShowPassword(false)
                setRecover(false)
                setRegister(false)
                setMessage('')
              }}
            >
              {['teacher', 'principal'].map((r) => (
                <option key={r} value={r}>
                  {r === 'teacher' ? 'Teacher' : 'Principal'}
                </option>
              ))}
            </select>
          </label>
        )}
        {type === 'teacher' && (
          <label>
            Teacher ID
            <input
              required
              name="teacher"
              autoComplete="username"
              list="staff-ids"
              placeholder="Enter your assigned teacher ID"
            />
            <datalist id="staff-ids">
              {['teacher-cst', 'teacher-me', 'teacher-che'].map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
          </label>
        )}
        {type === 'student' && (
          <label>
            Registration number
            <input required name="id" maxLength="40" autoComplete="username" />
          </label>
        )}
        {register && (
          <>
            <label>
              Student name (optional)
              <input name="name" maxLength="100" autoComplete="name" />
            </label>
            <label>
              Program and semester
              <select name="room">
                {rooms.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label>
              Enrollment code
              <input name="enrollmentCode" required maxLength="100" autoComplete="off" />
            </label>
            <small>
              Ask your department teacher for a code for your registration number and semester.
            </small>
          </>
        )}
        {recover && (
          <label>
            Recovery code
            <input name="code" required />
          </label>
        )}
        <div>
          <label htmlFor="login-password">
            {recover ? 'New password' : register ? 'Create password' : 'Password'}
          </label>
          <div className="password-field">
            <input
              id="login-password"
              required
              type={showPassword ? 'text' : 'password'}
              name="password"
              minLength={register || recover ? 8 : 1}
              maxLength="128"
              autoComplete={register || recover ? 'new-password' : 'current-password'}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {showPassword && <path d="M3 3l18 18" />}
              </svg>
            </button>
          </div>
        </div>
        <button>
          {recover ? 'Save new password' : register ? 'Submit for teacher approval' : 'Sign in'}
        </button>
        {type !== 'principal' && !register && (
          <button
            type="button"
            className="light"
            onClick={() => {
              setRecover(!recover)
              setMessage('')
            }}
          >
            {recover ? 'Back to sign in' : 'Use a recovery code'}
          </button>
        )}
        {type === 'student' && !recover && (
          <button
            className="light"
            type="button"
            onClick={() => {
              setRegister(!register)
              setMessage('')
            }}
          >
            {register ? 'Already registered? Sign in' : 'Register a student account'}
          </button>
        )}
      </form>
      <p role="status">{message}</p>
    </main>
  )
}
export function Approvals({ api, department: assigned }) {
  const [filter, setFilter] = useState('CST')
  const department = assigned || filter
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [invitation, setInvitation] = useState(null)
  const [issuing, setIssuing] = useState(false)
  const [rev, refresh] = useState(0)

  useEffect(() => {
    let active = true
    api('registrations')
      .then((list) => {
        if (active) setRows(list)
      })
      .catch((error) => {
        if (active) setMessage(error.message)
      })
    return () => {
      active = false
    }
  }, [rev, api])

  async function issue(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { id, semester } = Object.fromEntries(new FormData(form))
    setIssuing(true)
    setInvitation(null)
    setMessage('')
    try {
      const room = department + '-' + semester
      const { code, expires } = await api('registrations/enrollment-code', { id, room })
      setInvitation({ code, expires, id: id.trim(), room })
      form.reset()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setIssuing(false)
    }
  }

  async function approve(id) {
    try {
      await api('registrations/approve', { id })
      setRows((list) => list.filter((student) => student.id !== id))
      setMessage(id + ' approved.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  return (
    <main>
      <div className="bar">
        <h1>{department} student approvals</h1>
        {!assigned && (
          <label>
            Department
            <select
              value={filter}
              disabled={issuing}
              onChange={(event) => {
                setFilter(event.target.value)
                setInvitation(null)
              }}
            >
              {['CST', 'ME', 'CHE'].map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
        )}
        <button onClick={() => refresh((value) => value + 1)}>Refresh</button>
      </div>
      <form onSubmit={issue}>
        <h2>Issue an enrollment code</h2>
        <p>
          Verify the student’s registration number and semester against the college roster first.
        </p>
        <label>
          Registration number
          <input name="id" required maxLength="40" disabled={issuing} />
        </label>
        <label>
          Semester
          <select name="semester" disabled={issuing}>
            {[1, 2, 3, 4, 5, 6].map((semester) => (
              <option key={semester} value={semester}>
                Semester {semester}
              </option>
            ))}
          </select>
        </label>
        <button disabled={issuing}>{issuing ? 'Issuing…' : 'Issue enrollment code'}</button>
      </form>
      {invitation && (
        <article role="status">
          <strong>{invitation.code}</strong>
          <p>
            Issued for {invitation.id} in {invitation.room}. Share privately with that student. It
            expires {new Date(invitation.expires).toLocaleString()}.
          </p>
          <button className="light" onClick={() => setInvitation(null)}>
            Hide code
          </button>
        </article>
      )}
      {message && <p role="status">{message}</p>}
      {[1, 2, 3, 4, 5, 6].map((semester) => {
        const pending = rows.filter((student) => student.room === department + '-' + semester)
        return (
          <section key={semester}>
            <h2>
              Semester {semester} · {pending.length} pending
            </h2>
            {pending.map((student) => (
              <article key={student.id}>
                <strong>{student.id}</strong>
                {student.name && student.name !== student.id && <p>{student.name}</p>}
                {student.verified ? (
                  <button onClick={() => approve(student.id)}>Approve</button>
                ) : (
                  <p>
                    Enrollment code required. Issue a code so the student can submit their
                    registration again.
                  </p>
                )}
              </article>
            ))}
          </section>
        )
      })}
    </main>
  )
}
export function Principal({ api, logout }) {
  const [rows, setRows] = useState([]),
    [message, setMessage] = useState(''),
    [revision, setRevision] = useState(0)
  useEffect(() => {
    api('principal/teachers')
      .then(setRows)
      .catch((e) => setMessage(e.message))
  }, [api, revision])
  async function save(event, extra) {
    event.preventDefault()
    const form = event.currentTarget
    try {
      await api('principal/teachers', { ...Object.fromEntries(new FormData(form)), ...extra })
      form.reset()
      setMessage('Assignment saved.')
      setRevision((v) => v + 1)
    } catch (e) {
      setMessage(e.message)
    }
  }
  function departments(value) {
    return (
      <label>
        Department
        <select name="department" defaultValue={value}>
          {['CST', 'ME', 'CHE'].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <main>
      <div className="bar">
        <h1>Teacher assignments</h1>
        <button onClick={logout}>Sign out</button>
      </div>
      <form onSubmit={(e) => save(e, { action: 'create' })}>
        <h2>Assign a teacher</h2>
        <label>
          Teacher ID
          <input required name="id" placeholder="staff-example" pattern="staff-[a-z0-9-]{1,35}" />
        </label>
        {departments('CST')}
        <label>
          Teacher password
          <input
            required
            name="password"
            type="password"
            minLength="8"
            maxLength="128"
            autoComplete="new-password"
          />
        </label>
        <button>Create teacher account</button>
      </form>
      <p role="status">{message}</p>
      <h2>Assigned teachers</h2>
      {!rows.length && <p>No individual teacher assignments yet.</p>}
      {rows.map((row) => (
        <form
          key={row.id + row.department}
          onSubmit={(e) => save(e, { id: row.id, action: 'move' })}
        >
          <strong>{row.id}</strong>
          {departments(row.department)}
          <button>Save department</button>
        </form>
      ))}
    </main>
  )
}
export function LibraryDesk({ book, students, save }) {
  const [status, setStatus] = useState(book.status)
  return (
    <details>
      <summary>Manage copy</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const fields = Object.fromEntries(new FormData(e.currentTarget))
          save({
            action: 'Update',
            ...fields,
            previous: book.status,
            previousBorrower: book.borrower || null,
          })
        }}
      >
        <label>
          Status
          <select name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {['Available', 'Reserved', 'Issued'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {status !== 'Available' && (
          <label>
            Borrower
            <select name="student" required defaultValue={book.borrower || ''}>
              <option value="">Select approved student</option>
              {book.borrower && !students.some((s) => s.id === book.borrower) && (
                <option>{book.borrower}</option>
              )}
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                </option>
              ))}
            </select>
          </label>
        )}
        <button>Save changes</button>
      </form>
      <button
        disabled={book.status !== 'Available'}
        onClick={() => {
          if (confirm('Delete this available copy of ' + book.title + '?'))
            save({ action: 'Delete' })
        }}
      >
        Delete copy
      </button>
    </details>
  )
}

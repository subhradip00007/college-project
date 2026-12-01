import { useEffect, useState } from 'react'
import { LibraryDesk } from './Accounts.jsx'
import AttendanceSheet from './AttendanceSheet.jsx'
import ClassroomComposer from './ClassroomComposer.jsx'
import { api } from './api.js'
import { rooms } from './campus.js'

function RoomPicker({ room, department, onChange }) {
  const choices = rooms.filter((choice) => !department || choice.startsWith(department + '-'))
  return (
    <select value={room} onChange={(event) => onChange(event.target.value)} aria-label="Classroom">
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {choice.replace('-', ' · Semester ')}
        </option>
      ))}
    </select>
  )
}

function bookAction(book, user, isStaff) {
  if (isStaff) {
    if (book.status === 'Reserved') return 'Issue'
    if (book.status === 'Issued') return 'Return'
  } else if (user.role === 'student') {
    if (book.status === 'Available') return 'Reserve'
    if (book.status === 'Reserved' && book.borrower === user.id) return 'Cancel'
  }
  return null
}

function Library({ books, students, user, isStaff, save }) {
  const [query, setQuery] = useState('')
  const count = (status) => books.filter((book) => book.status === status).length
  const matchingBooks = books.filter((book) =>
    (book.title + book.author + book.shelf).toLowerCase().includes(query.toLowerCase()),
  )

  async function addBook(event) {
    event.preventDefault()
    const form = event.currentTarget
    await save('books', Object.fromEntries(new FormData(form)), form)
  }

  return (
    <>
      <p>
        {books.length} copies · {count('Available')} available · {count('Reserved')} reserved ·{' '}
        {count('Issued')} issued
      </p>
      <input
        aria-label="Search books"
        placeholder="Search title, author or shelf"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {isStaff && (
        <form onSubmit={addBook}>
          <h3>Add a library copy</h3>
          {['title', 'author', 'shelf'].map((name) => (
            <input key={name} required name={name} placeholder={name} aria-label={name} />
          ))}
          <button>Add book</button>
        </form>
      )}
      {matchingBooks.map((book) => {
        const action = bookAction(book, user, isStaff)
        const bookPath = 'books/' + book.id
        return (
          <article key={book.id}>
            <strong>{book.title}</strong>
            <p>
              {book.author} · {book.shelf} · Copy {book.id}
            </p>
            {isStaff && (
              <LibraryDesk
                key={[book.id, book.status, book.borrower].join('|')}
                students={students}
                book={book}
                save={(body) => save(bookPath, body)}
              />
            )}
            {book.status}
            {book.borrower && ' · ' + book.borrower}
            {book.due && ' · Due ' + book.due}
            {action && <button onClick={() => save(bookPath, { action })}>{action}</button>}
          </article>
        )
      })}
    </>
  )
}

function Classroom({ room, posts, isStaff, refresh }) {
  return (
    <>
      <ClassroomComposer key={room} room={room} teacher={isStaff} api={api} onClassPost={refresh} />
      {!posts.length && <p>No posts yet in this classroom.</p>}
      {posts.map((post) => (
        <article key={post.id}>
          <small>
            {post.kind} · {post.author} · {post.date} UTC
          </small>
          <h3>{post.subject}</h3>
          <p className="message">{post.body}</p>
          {post.filename && (
            <a href={'/api/rooms/' + room + '/files/' + post.id}>Download {post.filename}</a>
          )}
        </article>
      ))}
    </>
  )
}

export default function Workspace({ user, tab, logout }) {
  const [room, setRoom] = useState(user.room || (user.department || 'CST') + '-1')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [students, setStudents] = useState([])
  const isLibrary = tab === 'Library'
  const isStaff = user.role === 'teacher' || user.role === 'principal'
  const path = isLibrary ? 'books' : 'rooms/' + room

  useEffect(() => {
    if (!isStaff || !isLibrary) return
    let active = true
    api('borrowers')
      .then((list) => {
        if (active) setStudents(list)
      })
      .catch((error) => {
        if (active) setError(error.message)
      })
    return () => {
      active = false
    }
  }, [isStaff, isLibrary, revision])

  useEffect(() => {
    let active = true
    api(path)
      .then((result) => {
        if (!active) return
        setData(result)
        setError('')
      })
      .catch((error) => {
        if (active) setError(error.message)
      })
    return () => {
      active = false
    }
  }, [path, revision])

  useEffect(() => {
    if (tab !== 'Attendance') return
    const refreshVisibleSheet = () => {
      if (document.visibilityState === 'visible') setRevision((current) => current + 1)
    }
    const timer = setInterval(refreshVisibleSheet, 15000)
    window.addEventListener('focus', refreshVisibleSheet)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refreshVisibleSheet)
    }
  }, [tab])

  function refresh() {
    setError('')
    setRevision((current) => current + 1)
  }

  function changeRoom(nextRoom) {
    setData(null)
    setError('')
    setRoom(nextRoom)
  }

  async function save(url, body, form) {
    try {
      await api(url, body)
      form?.reset()
      refresh()
    } catch (error) {
      setError(error.message)
    }
  }

  async function addSubject(name) {
    const saved = await api(path + '/subjects', { name })
    setData(
      (current) =>
        current && {
          ...current,
          subjects: [...new Set([...current.subjects, saved.name])].sort(),
        },
    )
    return saved.name
  }

  async function changeTerm(body) {
    await api(path + '/terms', body)
    refresh()
  }

  async function promote(body) {
    await api(path + '/promote', body)
    refresh()
  }

  async function recordAttendance(mark) {
    await api(path + '/marks', mark)
    setData((current) => {
      if (!current) return current
      const otherMarks = current.marks.filter(
        (entry) =>
          entry.student !== mark.student ||
          entry.day !== mark.day ||
          entry.subject !== mark.subject,
      )
      return { ...current, marks: [...otherMarks, mark] }
    })
  }

  function showWorkspace() {
    if (!data) return error ? null : <p>Loading…</p>
    if (isLibrary)
      return <Library books={data} students={students} user={user} isStaff={isStaff} save={save} />
    if (tab === 'Classroom')
      return <Classroom room={room} posts={data.posts} isStaff={isStaff} refresh={refresh} />
    return (
      <AttendanceSheet
        key={room}
        room={room}
        teacher={isStaff}
        data={data}
        addSubject={addSubject}
        manage={changeTerm}
        promote={promote}
        record={recordAttendance}
      />
    )
  }

  return (
    <main>
      <div className="bar">
        <small>{user.role === 'student' ? user.id : user.name}</small>
        <button className="light" onClick={logout}>
          Sign out
        </button>
      </div>
      <div className="bar">
        <h1>{tab}</h1>
        {!isLibrary &&
          (isStaff ? (
            <RoomPicker room={room} department={user.department} onChange={changeRoom} />
          ) : (
            <strong>{room}</strong>
          ))}
        <button className="light" onClick={refresh}>
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {showWorkspace()}
    </main>
  )
}

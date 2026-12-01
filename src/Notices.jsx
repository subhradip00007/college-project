import { useEffect, useState } from 'react'

import { readOptionalAttachment } from './attachments.js'

function semesterLabel(room) {
  const [department, semester] = room.split('-')
  return department + ' · Semester ' + semester
}

export default function Notices({ api, user, rooms }) {
  const role = user?.role
  const targetRooms =
    role === 'principal' ? rooms : rooms.filter((room) => room.startsWith(user?.department + '-'))
  const [rows, setRows] = useState(null)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(null)

  useEffect(() => {
    let active = true
    api('notices')
      .then((list) => {
        if (active) setRows(list)
      })
      .catch((error) => {
        if (active) setLoadError(error.message)
      })
    return () => {
      active = false
    }
  }, [api, loadAttempt])

  async function publish(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const file = fields.get('file')
    setBusy(true)
    setMessage('')
    try {
      const payload = {
        title: fields.get('title'),
        body: fields.get('body'),
        audience: fields.get('audience'),
      }
      payload.attachment = await readOptionalAttachment(file)
      const notice = await api('notices', payload)
      setRows((list) => [notice, ...list])
      form.reset()
      setMessage('Notice published.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(notice) {
    const detail = notice.filename ? ' and its attachment' : ''
    if (!window.confirm('Delete "' + notice.title + '"' + detail + '?')) return
    setDeleting(notice.id)
    setMessage('')
    try {
      await api('notices/' + notice.id, undefined, 'DELETE')
      setRows((list) => list.filter((row) => row.id !== notice.id))
      setMessage('Notice deleted.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setDeleting(null)
    }
  }

  return (
    <>
      {['teacher', 'principal'].includes(role) && (
        <form onSubmit={publish}>
          <h2>Post a notice</h2>
          <label>
            Audience
            <select name="audience" defaultValue="all">
              <option value="all">All departments and semesters (public)</option>
              {targetRooms.map((room) => (
                <option key={room} value={room}>
                  {semesterLabel(room)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Title
            <input required name="title" maxLength="160" />
          </label>
          <label>
            Notice text
            <textarea required name="body" maxLength="8000" />
          </label>
          <label>
            Attachment (optional, up to 2 MB)
            <input type="file" name="file" />
          </label>
          <button disabled={busy || deleting !== null || rows === null}>
            {busy ? 'Publishing…' : 'Publish notice'}
          </button>
        </form>
      )}
      <p role="status">{message || (rows?.length === 0 ? 'No notices to display.' : '')}</p>
      {rows === null &&
        (loadError ? (
          <div>
            <p role="alert">{loadError}</p>
            <button
              type="button"
              className="light"
              onClick={() => {
                setLoadError('')
                setLoadAttempt((attempt) => attempt + 1)
              }}
            >
              Retry loading notices
            </button>
          </div>
        ) : (
          <p role="status">Loading notices…</p>
        ))}

      {rows?.map((notice) => (
        <article key={notice.id}>
          <small>
            {notice.room ? semesterLabel(notice.room) : 'All semesters'} · {notice.author} ·{' '}
            {new Date(notice.created.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN')}
          </small>
          <h2>{notice.title}</h2>
          <p className="message">{notice.body}</p>
          {notice.canDelete && (
            <button
              type="button"
              className="light"
              aria-label={'Delete notice: ' + notice.title}
              disabled={busy || deleting !== null}
              onClick={() => remove(notice)}
            >
              {deleting === notice.id ? 'Deleting…' : 'Delete notice'}
            </button>
          )}
          {notice.filename && (
            <a href={'/api/notices/' + notice.id + '/attachment'} download>
              Download {notice.filename}
            </a>
          )}
        </article>
      ))}
    </>
  )
}

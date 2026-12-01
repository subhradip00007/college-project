import { useEffect, useState } from 'react'
import { api } from './api.js'

export default function ActivityLog({ department }) {
  const [rows, setRows] = useState([])
  const [revision, setRevision] = useState(0)
  const [status, setStatus] = useState('loading')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true
    api('activity')
      .then((entries) => {
        if (!active) return
        setRows(entries)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
    }
  }, [revision])

  function refresh() {
    setStatus('loading')
    setRevision((current) => current + 1)
  }

  const groups = new Map()
  const search = query.trim().toLowerCase()
  for (const row of rows) {
    const text = (row.actor + ' ' + row.message).toLowerCase()
    if (!text.includes(search)) continue

    const date = new Date(row.created.replace(' ', 'T') + 'Z')
    const day = date.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push({ ...row, date })
  }

  let content
  if (status === 'loading') {
    content = <p role="status">Loading activity…</p>
  } else if (status === 'error') {
    content = <p role="alert">Could not load activity. Select Refresh to try again.</p>
  } else if (groups.size === 0) {
    content = (
      <p>{query ? 'No matching entries.' : 'No activity recorded for this department yet.'}</p>
    )
  } else {
    content = [...groups].map(([day, entries]) => (
      <section key={day}>
        <h2>{day}</h2>
        <ol>
          {entries.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.date.toISOString()}>
                {entry.date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </time>
              <div>
                <strong>{entry.message}</strong>
                <small>{entry.actor}</small>
              </div>
            </li>
          ))}
        </ol>
      </section>
    ))
  }

  return (
    <main className="activity">
      <div className="activity-head">
        <div>
          <small>{department ? department + ' department' : 'All departments'}</small>
          <h1>Teacher activity log</h1>
        </div>
        <button className="light" disabled={status === 'loading'} onClick={refresh}>
          Refresh
        </button>
      </div>
      <label className="activity-search">
        Search recent activity
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by action, teacher or registration number"
        />
      </label>
      {content}
    </main>
  )
}

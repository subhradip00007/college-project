import { useState } from 'react'
import { readOptionalAttachment } from './attachments.js'

export default function ClassroomComposer({ room, teacher, api, onClassPost }) {
  const [kind, setKind] = useState('Message')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const isNotice = kind === 'Notice'

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const subject = fields.get('subject')
    const body = fields.get('body')
    setBusy(true)
    setFeedback(null)

    try {
      const attachment = await readOptionalAttachment(fields.get('upload'))
      if (isNotice) {
        await api('notices', { title: subject, body, audience: 'all', attachment })
        setFeedback({
          message: 'Notice published for all departments and semesters.',
          notice: true,
        })
      } else {
        const post = { kind, subject, body }
        if (attachment) {
          post.filename = attachment.name
          post.data = attachment.data
        }
        await api('rooms/' + room + '/posts', post)
        onClassPost()
      }
      form.reset()
      setKind('Message')
    } catch (error) {
      setFeedback({ message: error.message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setFeedback(null)}>
      <h3>{isNotice ? 'Post a college-wide notice' : 'Post to ' + room}</h3>
      {teacher && (
        <label>
          Post type
          <select value={kind} disabled={busy} onChange={(event) => setKind(event.target.value)}>
            <option>Message</option>
            <option>Task</option>
            <option value="Notice">Notice for all semesters</option>
          </select>
        </label>
      )}
      {isNotice && (
        <small>Everyone on the portal can read this notice and download its attachment.</small>
      )}
      <label>
        {isNotice ? 'Notice title' : 'Subject'}
        <input name="subject" required disabled={busy} maxLength={isNotice ? 160 : undefined} />
      </label>
      <label>
        {isNotice ? 'Notice text' : 'Post text'}
        <textarea name="body" required disabled={busy} maxLength={isNotice ? 8000 : undefined} />
      </label>
      {teacher && (
        <label>
          Attachment (optional, up to 2 MB)
          <input type="file" name="upload" disabled={busy} />
        </label>
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Posting…' : isNotice ? 'Publish notice for all semesters' : 'Post to classroom'}
      </button>
      {feedback && (
        <div role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
          {feedback.notice && (
            <>
              {' '}
              <a href="#Notice">View notices</a>
            </>
          )}
        </div>
      )}
    </form>
  )
}

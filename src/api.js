export async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
  const options = { method }
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(body)
  }

  const response = await fetch('/api/' + path, options)
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(result.error || 'Request failed. Please try again.')
  }
  return result
}

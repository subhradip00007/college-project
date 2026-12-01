import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const deriveKey = promisify(scrypt)
let activeJobs = 0

async function hashPassword(value, salt) {
  if (activeJobs >= 8) {
    throw Object.assign(new Error('Authentication is busy. Try again shortly.'), { status: 429 })
  }
  activeJobs++
  try {
    return await deriveKey(value, salt, 64)
  } finally {
    activeJobs--
  }
}

export async function createPasswordHash(value) {
  const salt = randomBytes(16).toString('hex')
  return { salt, hash: (await hashPassword(value, salt)).toString('hex') }
}

export async function matchesPassword(value, { salt, hash }) {
  const expected = Buffer.from(hash, 'hex')
  const candidate = await hashPassword(value, salt)
  return expected.length === candidate.length && timingSafeEqual(candidate, expected)
}

export function tokenDigest(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function matchesConfiguredPassword(value, configured) {
  if (!configured) return false
  return timingSafeEqual(
    Buffer.from(tokenDigest(value), 'hex'),
    Buffer.from(tokenDigest(configured), 'hex'),
  )
}

export function rateLimit({ limit, windowMs, key }) {
  const attempts = new Map()
  const prune = setInterval(
    () => {
      const now = Date.now()
      for (const [id, entry] of attempts) {
        if (entry.expires <= now) attempts.delete(id)
      }
    },
    Math.min(windowMs, 60_000),
  )
  prune.unref()

  return (req, res, next) => {
    const id = key(req)
    const now = Date.now()
    let entry = attempts.get(id)
    if (!entry || entry.expires <= now) {
      entry = { count: 0, expires: now + windowMs }
      attempts.set(id, entry)
    }
    if (entry.count >= limit) {
      return res
        .set('Retry-After', String(Math.ceil((entry.expires - now) / 1000)))
        .status(429)
        .json({ error: 'Too many authentication attempts. Try again later.' })
    }
    entry.count++
    next()
  }
}

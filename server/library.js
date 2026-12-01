export function registerLibraryRoutes(app, db, students) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS books(id INTEGER PRIMARY KEY,title TEXT,author TEXT,shelf TEXT);' +
      'CREATE TABLE IF NOT EXISTS loans(book INTEGER PRIMARY KEY,student TEXT,status TEXT,due TEXT);',
  )

  // Keep old links from pointing at a new book after a copy is deleted.
  db.exec(
    'CREATE TABLE IF NOT EXISTS book_id_sequence(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_id INTEGER NOT NULL);' +
      'INSERT OR IGNORE INTO book_id_sequence SELECT 1, MAX(COALESCE(MAX(id),0), unixepoch()*1000) FROM books;',
  )
  const nextBookId = db.prepare(
    'UPDATE book_id_sequence SET last_id=last_id+1 WHERE singleton=1 RETURNING last_id',
  )
  const addBook = db.prepare('INSERT INTO books(id,title,author,shelf) VALUES(?,?,?,?)')

  app.get('/api/books', (req, res) =>
    res.json(
      db
        .prepare(
          "SELECT books.*,coalesce(status,'Available') status,CASE WHEN student=? OR ?=1 THEN student END borrower,CASE WHEN student=? OR ?=1 THEN due END due FROM books LEFT JOIN loans ON books.id=loans.book",
        )
        .all(req.user.id, Number(req.staff), req.user.id, Number(req.staff)),
    ),
  )
  app.post('/api/books', (req, res) => {
    if (!req.staff) return res.sendStatus(403)
    const { title, author, shelf } = req.body
    if (![title, author, shelf].every((x) => typeof x === 'string' && x.trim()))
      return res.status(400).json({ error: 'Complete all book fields.' })
    db.exec('BEGIN IMMEDIATE')
    try {
      const id = nextBookId.get().last_id
      addBook.run(id, title.trim(), author.trim(), shelf.trim())
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.json({ ok: true })
  })
  app.post('/api/books/:id', (req, res) => {
    const id = req.params.id,
      action = req.body.action
    if (!db.prepare('SELECT id FROM books WHERE id=?').get(id)) return res.sendStatus(404)
    if (['Update', 'Delete'].includes(action)) {
      if (!req.staff) return res.sendStatus(403)
      const current = db.prepare('SELECT * FROM loans WHERE book=?').get(id)
      if (action === 'Delete') {
        if (current)
          return res.status(409).json({ error: 'Return or release this copy before deleting it.' })
        db.prepare('DELETE FROM books WHERE id=?').run(id)
      } else {
        const { status, student, previous, previousBorrower } = req.body
        if (
          previous !== (current?.status || 'Available') ||
          previousBorrower !== (current?.student || null)
        )
          return res.status(409).json({ error: 'This copy changed. Refresh before editing.' })
        if (status === 'Available') db.prepare('DELETE FROM loans WHERE book=?').run(id)
        else {
          if (
            !['Reserved', 'Issued'].includes(status) ||
            (!students().some((s) => s.id === student) && current?.student !== student) ||
            !student
          )
            return res.status(400).json({ error: 'Choose an approved borrower.' })
          const due = status === 'Issued' && current?.student === student ? current?.due : null
          db.prepare(
            "INSERT OR REPLACE INTO loans VALUES(?,?,?,CASE WHEN ?='Issued' THEN coalesce(?,date('now','+14 days')) END)",
          ).run(id, student, status, status, due || null)
        }
      }
      return res.json({ ok: true })
    }
    let result
    if (action === 'Reserve' && req.user.role === 'student')
      result = db
        .prepare("INSERT OR IGNORE INTO loans VALUES(?,?,'Reserved',NULL)")
        .run(id, req.user.id)
    if (action === 'Cancel')
      result = db
        .prepare("DELETE FROM loans WHERE book=? AND student=? AND status='Reserved'")
        .run(id, req.user.id)
    if (req.staff && action === 'Issue')
      result = db
        .prepare(
          "UPDATE loans SET status='Issued',due=date('now','+14 days') WHERE book=? AND status='Reserved'",
        )
        .run(id)
    if (req.staff && action === 'Return')
      result = db.prepare("DELETE FROM loans WHERE book=? AND status='Issued'").run(id)
    if (!result?.changes)
      return res.status(409).json({ error: 'Action unavailable. Refresh the catalog.' })
    res.json({ ok: true })
  })
}

import { useEffect, useState } from 'react'
import ActivityLog from './ActivityLog.jsx'
import { Login, Approvals, Principal } from './Accounts.jsx'
import Directory from './Directory.jsx'
import PublicPages from './PublicPages.jsx'
import Workspace from './Workspace.jsx'
import { api } from './api.js'
import { campusMap, rooms, services } from './campus.js'
import './App.css'

const workspacePages = services.map(([name]) => name)
const publicPages = ['Home', 'Institute', 'Notice', 'Admission', 'Scholarship']
const staffPages = ['Account directory', 'Student approvals', 'Activity log']

function readPage() {
  return location.hash.slice(1).replace(/%20/g, ' ') || 'Home'
}

function openPage(page) {
  location.hash = page
}

function Header({ page, links }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header>
      <a className="brand" href="#Home">
        <img src="/logo.png" alt="" />
        Uluberia Government Polytechnic College
      </a>
      <button
        className="menu-toggle light"
        aria-controls="main-nav"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen(!menuOpen)}
      >
        Menu
      </button>
      <nav
        id="main-nav"
        className={menuOpen ? 'expanded' : 'closed'}
        aria-label="Main navigation"
        onClick={(event) => {
          if (event.target.closest('a')) setMenuOpen(false)
        }}
      >
        {links.map((name) =>
          name === 'Institute' ? (
            <details key={name}>
              <summary>Institute</summary>
              <aside>
                {['Institute', 'Faculty', 'Alumni'].map((link) => (
                  <a
                    key={link}
                    href={'#' + link}
                    onClick={(event) => {
                      event.currentTarget.closest('details').open = false
                    }}
                  >
                    {link === 'Faculty' ? 'Faculty & staff' : link}
                  </a>
                ))}
              </aside>
            </details>
          ) : (
            <a href={'#' + name} aria-current={page === name ? 'page' : undefined} key={name}>
              {name}
            </a>
          ),
        )}
      </nav>
    </header>
  )
}

function Footer() {
  const groups = [
    [
      'Campus services',
      [
        ['Classroom', 'Classroom'],
        ['Attendance', 'Attendance'],
        ['Library', 'Library'],
        ['Scholarship checker', 'Scholarship'],
      ],
    ],
    [
      'College links',
      [
        ['Home', 'Home'],
        ['Institute', 'Institute'],
        ['Faculty & staff', 'Faculty'],
        ['Notices', 'Notice'],
        ['Admission', 'Admission'],
      ],
    ],
  ]

  return (
    <footer className="campus-footer">
      <section>
        <strong>Uluberia Government Polytechnic</strong>
        <address>
          Mouza–Barberia JL No-34 L.R.
          <br />
          Khatian No-1, Boalia
          <br />
          Uluberia, Howrah 711316
        </address>
        <a href="mailto:uluberiagovpoly@gmail.com">uluberiagovpoly@gmail.com</a>
        <a href={campusMap}>Open campus in Google Maps ↗</a>
      </section>
      {groups.map(([title, links]) => (
        <nav key={title} aria-label={'Footer ' + title}>
          <strong>{title}</strong>
          {links.map(([label, page]) => (
            <a key={page} href={'#' + page}>
              {label}
            </a>
          ))}
        </nav>
      ))}
    </footer>
  )
}

export default function App() {
  const [page, setPage] = useState(readPage)
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    api('me')
      .then((account) => {
        if (active) setUser(account)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReady(true)
      })
    const followHash = () => setPage(readPage())
    window.addEventListener('hashchange', followHash)
    return () => {
      active = false
      window.removeEventListener('hashchange', followHash)
    }
  }, [])

  const isWorkspace = workspacePages.includes(page)
  const isLogin = page.startsWith('Login-')
  const isPrincipal = user?.role === 'principal'
  const isStaff = isPrincipal || user?.role === 'teacher'

  function signedIn(account) {
    setUser(account)
    if (account.role === 'principal') openPage('Teacher assignments')
    else openPage(isWorkspace ? page : 'Classroom')
  }

  async function logout() {
    await api('logout', {})
    setUser(null)
    openPage('Home')
  }

  function showContent() {
    const staffOnlyPage = staffPages.includes(page) || page === 'Teacher assignments'
    if (!ready && (isWorkspace || isLogin || staffOnlyPage)) return <main>Loading…</main>
    if ((isWorkspace && !user) || isLogin) {
      const role = isLogin ? page.slice('Login-'.length) : 'student'
      return (
        <Login
          rooms={rooms}
          api={api}
          key={page}
          role={role}
          done={signedIn}
          close={() => openPage('Home')}
        />
      )
    }
    if (isWorkspace) return <Workspace key={page} tab={page} user={user} logout={logout} />

    if (page === 'Teacher assignments') {
      return isPrincipal ? (
        <Principal api={api} logout={logout} />
      ) : (
        <main>
          <a href="#Login-principal">Principal sign in</a>
        </main>
      )
    }
    if (page === 'Account directory' && isStaff)
      return <Directory api={api} principal={isPrincipal} />
    if (page === 'Student approvals') {
      return isStaff ? (
        <Approvals api={api} department={user.department} />
      ) : (
        <main>
          <a href="#Login-teacher">Teacher sign in</a>
        </main>
      )
    }
    if (page === 'Activity log' && isStaff) return <ActivityLog department={user.department} />
    if (staffOnlyPage && page !== 'Activity log')
      return (
        <main>
          <a href="#Login-teacher">Staff sign in</a>
        </main>
      )

    if (page === 'Activity log') {
      return <PublicPages page="Home" open={openPage} login={(role) => openPage('Login-' + role)} />
    }
    return (
      <PublicPages
        page={page}
        open={openPage}
        user={user}
        login={(role) => openPage(user ? 'Classroom' : 'Login-' + role)}
      />
    )
  }

  const links = [...publicPages, ...workspacePages]
  if (isPrincipal) links.push('Teacher assignments')
  if (isStaff) links.push(...staffPages)

  return (
    <>
      <Header page={page} links={links} />
      {showContent()}
      <Footer />
    </>
  )
}

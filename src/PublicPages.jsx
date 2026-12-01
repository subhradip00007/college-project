import Admission from './Admission.jsx'
import Checker from './Checker.jsx'
import Institute from './Institute.jsx'
import Notices from './Notices.jsx'
import faculty from './faculty.json'
import { api } from './api.js'
import { campusMap, programs, rooms, services } from './campus.js'

const scholarships = [
  ['SVMCM', 'https://svmcm.wb.gov.in/'],
  ['OASIS', 'https://oasis.gov.in/'],
  ['Aikyashree', 'https://wbmdfcscholarship.in/'],
  ['National Scholarship Portal', 'https://scholarships.gov.in/'],
]

function Home({ open, login }) {
  return (
    <>
      <div className="hero">
        <div>
          <small>ULUBERIA · HOWRAH</small>
          <h1>
            Uluberia Government
            <br />
            Polytechnic College
          </h1>
          <p>Welcome to your campus portal.</p>
          <button onClick={() => login('student')}>Student sign in</button>{' '}
          <button className="light" onClick={() => login('teacher')}>
            Teacher sign in
          </button>
        </div>
      </div>
      <main>
        <h2>Campus services</h2>
        <div className="grid">
          {services.map(([name, icon, description]) => (
            <button className="card" key={name} onClick={() => open(name)}>
              <b>{icon}</b>
              <h3>{name === 'Classroom' ? 'My classroom' : name}</h3>
              {description}
            </button>
          ))}
        </div>
      </main>
    </>
  )
}

function pageContent(page, user) {
  switch (page) {
    case 'Faculty':
      return faculty.map((person) => (
        <article key={person.name}>
          <strong>{person.name}</strong>
          <p>{person.role}</p>
        </article>
      ))
    case 'Alumni':
      return (
        <p>
          For alumni enquiries, contact the college at{' '}
          <a href="mailto:uluberiagovpoly@gmail.com">uluberiagovpoly@gmail.com</a>.
        </p>
      )
    case 'Admission':
      return <Admission programs={programs} />
    case 'Scholarship':
      return (
        <>
          <Checker />
          <p>Explore scholarship schemes listed by the college.</p>
          {scholarships.map(([name, url]) => (
            <article key={name}>
              <a href={url}>{name} ↗</a>
            </article>
          ))}
        </>
      )
    case 'Notice':
      return <Notices key={user?.id || 'guest'} api={api} user={user} rooms={rooms} />
    default:
      return <Institute programs={programs} maps={campusMap} />
  }
}

export default function PublicPages({ page, open, login, user }) {
  if (page === 'Home') return <Home open={open} login={login} />

  return (
    <main>
      <a href="#Home">Home</a>
      <h1>{page}</h1>
      {pageContent(page, user)}
    </main>
  )
}

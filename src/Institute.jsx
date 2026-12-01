const governmentPortal = 'https://polytechnic.wbtetsd.gov.in'
const instituteSlug = 'uluberia-government-polytechnic'
const sources = {
  profile: governmentPortal + '/' + instituteSlug,
  history: governmentPortal + '/polytechnic/institute/history/' + instituteSlug,
  affiliation: governmentPortal + '/polytechnic/institute/about-us/affiliation/' + instituteSlug,
  mission: governmentPortal + '/polytechnic/institute/mission-vision/' + instituteSlug,
  approval:
    governmentPortal + '/polytechnic/college/download_file/97e8527feaf77a97fc38f34216141515',
  directory: 'https://webscte.co.in/Diploma-Engineering-Technology-Institutes',
}

const milestones = [
  ['2012', 'Planning began under a Government of India development programme.'],
  ['2015', 'The West Bengal government sanctioned ₹14.39 crore for the campus building in Boalia.'],
  [
    'December 2020',
    'The Kolkata Metropolitan Development Authority completed the institute building.',
  ],
  ['2021–22', 'The first academic session opened with three diploma programmes.'],
]

const facilities = [
  'Library and tutorial rooms',
  'Engineering laboratories and workshops',
  'Computer centre and language laboratory',
  'Smart classrooms and student common rooms',
]

export default function Institute({ programs, maps }) {
  return (
    <div className="institute">
      <section className="institute-overview" aria-labelledby="institute-name">
        <div>
          <h2 id="institute-name">Uluberia Government Polytechnic</h2>
          <p>
            A West Bengal government polytechnic in Boalia, Howrah, offering three-year diplomas in
            engineering and technology since the 2021–22 academic session.
          </p>
          <a href={sources.profile}>Official institute website</a>
        </div>
        <img src="/college.jpg" alt="Uluberia Government Polytechnic campus building" />
      </section>

      <dl className="institute-facts">
        <div>
          <dt>Established</dt>
          <dd>2021</dd>
        </div>
        <div>
          <dt>State council institute code</dt>
          <dd>UGP</dd>
        </div>
        <div>
          <dt>Diploma programmes</dt>
          <dd>{Object.keys(programs).length}</dd>
        </div>
        <div>
          <dt>Campus</dt>
          <dd>Boalia, Howrah</dd>
        </div>
      </dl>

      <div className="institute-details">
        <section className="institute-card">
          <h2>Diploma programmes</h2>
          <ul className="institute-programmes">
            {Object.entries(programs).map(([code, name]) => (
              <li key={code}>
                <span>{name}</span>
                <span className="institute-code">{code}</span>
              </li>
            ))}
          </ul>
          <p>
            AICTE approved an initial intake of 60 students per programme for 2021–22. Check the
            Admission page for the current session.
          </p>
          <p className="institute-links">
            <a href="#Admission">Admission</a>
            <a href={sources.approval}>2021–22 AICTE approval letter (PDF)</a>
          </p>
        </section>

        <section className="institute-card">
          <h2>History</h2>
          <ol className="institute-timeline">
            {milestones.map(([year, description]) => (
              <li key={year}>
                <strong>{year}</strong> {description}
              </li>
            ))}
          </ol>
          <a href={sources.history}>Official institute history</a>
        </section>

        <section className="institute-card">
          <h2>Campus facilities</h2>
          <p>The institute website lists these facilities for teaching and student use.</p>
          <ul>
            {facilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>
            The institute’s mission includes practical learning, industry exposure, and guidance for
            employment or further study.
          </p>
          <a href={sources.mission}>Official vision and mission</a>
        </section>

        <section className="institute-card">
          <h2>Affiliation and contact</h2>
          <p>
            Affiliated with the West Bengal State Council of Technical and Vocational Education and
            Skill Development. The institute lists registration number <strong>WST/201/2021</strong>
            .
          </p>
          <address>
            Boalia, Uluberia I, Howrah
            <br />
            West Bengal 711316
            <br />
            <a href="mailto:uluberiagovpoly@gmail.com">uluberiagovpoly@gmail.com</a>
          </address>
          <p className="institute-links">
            <a href={maps}>Get directions</a>
            <a href={sources.affiliation}>Affiliation record</a>
            <a href={sources.directory}>State council directory</a>
          </p>
        </section>
      </div>

      <nav className="institute-more" aria-label="More about the institute">
        <a href="#Faculty">Faculty &amp; staff</a>
        <a href="#Alumni">Alumni</a>
      </nav>
    </div>
  )
}

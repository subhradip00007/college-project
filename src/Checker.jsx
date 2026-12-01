import { useState } from 'react'

const marks = ['80–100%', '60–79%', '50–59%', 'Below 50%']
const fields = [
  ['admission', 'Admission type', ['First year', 'Lateral entry']],
  ['gender', 'Gender', ['Male', 'Female']],
  ['religion', 'Religion', ['Hindu', 'Muslim', 'Christian', 'Buddhist', 'Jain']],
  ['category', 'Category', ['General', 'SC', 'ST', 'OBC']],
  ['tenth', 'Class 10 marks', marks],
  ['twelfth', 'Class 12 marks', [...marks, 'Not applicable']],
  [
    'year',
    'Class 10 passing year',
    Array.from({ length: new Date().getFullYear() - 2021 }, (_, i) =>
      String(new Date().getFullYear() - i),
    ).concat('Before 2022'),
  ],
]
const documents = {
  SVMCM: [
    'Class 10 marksheet',
    'Class 12 marksheet (optional)',
    'College admission receipt',
    'BDO income certificate',
    'Year gap certificate (if needed)',
  ],
  Aikyashree: ['Bank account details', 'Class 10 marksheet'],
  OASIS: [
    'Class 10 marksheet',
    'College admission receipt',
    'BDO income certificate',
    'Residential proof (Aadhaar card)',
  ],
  'NSP-Pragati': [],
}
const portals = {
  SVMCM: 'https://svmcm.wb.gov.in/',
  Aikyashree: 'https://wbmdfcscholarship.in/',
  OASIS: 'https://oasis.gov.in/',
  'NSP-Pragati': 'https://scholarships.gov.in/',
}

function match({ admission, gender, religion, category, tenth, twelfth, year }) {
  if (year === 'Before 2022') return null
  const firstYear = admission === 'First year'
  if (firstYear && gender === 'Female' && [tenth, twelfth].includes(marks[0])) return 'NSP-Pragati'
  const qualifying = firstYear ? tenth : twelfth
  if (marks.slice(0, 2).includes(qualifying)) return 'SVMCM'
  if (qualifying !== marks[2]) return null
  if (religion !== 'Hindu') return 'Aikyashree'
  return category === 'General' ? null : 'OASIS'
}

export default function Checker() {
  const [result, setResult] = useState(undefined)
  function check(event) {
    event.preventDefault()
    setResult(match(Object.fromEntries(new FormData(event.currentTarget))))
  }
  return (
    <form onSubmit={check} onChange={() => setResult(undefined)}>
      <h2>Scholarship eligibility checker</h2>
      <p>
        This checker uses the original college project’s rules. Confirm current eligibility and
        document requirements on the scheme’s official portal.
      </p>
      <details>
        <summary>Personal details (optional)</summary>
        <label>
          Name
          <input autoComplete="name" />
        </label>
        <label>
          Date of birth
          <input type="date" />
        </label>
        <label>
          Email address
          <input type="email" autoComplete="email" />
        </label>
      </details>
      {fields.map(([key, label, options]) => (
        <label key={key}>
          {label}
          <select name={key} defaultValue="" required>
            <option value="" disabled>
              Select an option
            </option>
            {options.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      ))}
      <button>Check eligibility</button>
      <div aria-live="polite">
        {result === null ? (
          <p>
            No matching scheme under the original checker’s rules. You can explore the scholarship
            links below.
          </p>
        ) : (
          result && (
            <section>
              <h3>{result}</h3>
              {documents[result].length > 0 && (
                <>
                  <strong>Document checklist</strong>
                  <ul>
                    {documents[result].map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              )}
              <a href={portals[result]}>Visit the official portal ↗</a>
            </section>
          )
        )}
      </div>
    </form>
  )
}

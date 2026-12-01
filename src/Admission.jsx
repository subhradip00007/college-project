export default function Admission({ programs }) {
  return (
    <div className="admission-layout">
      <section className="admission-intro">
        <h2>Apply for a diploma</h2>
        <p>
          Explore the three-year engineering programmes at Uluberia Government Polytechnic. Use the
          West Bengal Common Admission Portal to find the application for your session.
        </p>
        <a href="https://scvtwb.in/">Open the official admission portal ↗</a>
      </section>
      <section>
        <h2>Programmes offered</h2>
        <ul>
          {Object.entries(programs).map(([code, name]) => (
            <li key={code}>
              {name} ({code})
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>How to apply</h2>
        <ol>
          <li>Read the information brochure for your admission session and entry route.</li>
          <li>
            Register on the state portal, complete your application and save the acknowledgement.
          </li>
          <li>
            During choice filling, look for Uluberia Government Polytechnic and select your
            preferred branch.
          </li>
          <li>
            Check your allotment and follow the reporting and document verification instructions.
          </li>
        </ol>
      </section>
      <section>
        <h2>Eligibility and dates</h2>
        <p>
          Check the current session notice for subject requirements, application deadlines and
          counselling dates. For reference, the 2025–26 first-year brochure listed Class 10 or
          equivalent with Mathematics and Science or Physical Science.
        </p>
        <a href="https://scvtwb.in/Notice/Brochure_1styear_Session2025-26.pdf">
          Read the 2025–26 first-year brochure (PDF)
        </a>
      </section>
      <section>
        <h2>Contact the admission cell</h2>
        <address>
          Uluberia Government Polytechnic
          <br />
          Boalia, Uluberia, Howrah 711316
          <br />
          <a href="mailto:uluberiagovpoly@gmail.com">uluberiagovpoly@gmail.com</a>
        </address>
      </section>
    </div>
  )
}

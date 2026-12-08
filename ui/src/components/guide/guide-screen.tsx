import styles from "./guide.module.css";

type Section = { title: string; body: string[] };

const sections: Section[] = [
  {
    title: "What Care Compass does",
    body: [
      "Care Compass helps one mobile clinic van choose four Saturday stops in a county.",
      "You pick what matters most. The agents rank neighborhoods from public data, check who the stops reach, and explain each choice. You approve or change the plan. Nothing is final until you approve it.",
    ],
  },
  {
    title: "How the agents work together",
    body: [
      "A coordinator reads the county and gathers health, access and transit data in parallel.",
      "The planner scores every census tract four ways: people who cannot get to care, the most people, conditions the van can screen, and the team's priority score. It recommends one ranking and says why. It never sees race or ethnicity.",
      "The auditor is the only agent that can read census demographics. It checks who the four stops reach. If a group is under-served, it rejects the plan and the next ranking goes to audit.",
      "The explainer writes, in plain words, why each stop was chosen.",
    ],
  },
  {
    title: "Where the data comes from",
    body: [
      "CDC PLACES: modeled rates of illness, insurance and transport barriers for each census tract.",
      "HRSA and CMS: health centers, shortage areas and certified facilities. These are federal lists only, so every distance is an upper bound.",
      "CDC Social Vulnerability Index and the American Community Survey: vehicle access and the demographics that only the auditor reads.",
      "EPA and CDC: daily PM2.5 air quality on a 12 km grid, too coarse to tell one block from the next.",
    ],
  },
  {
    title: "Tech stack",
    body: [
      "Interface: Next.js and React, with Leaflet maps.",
      "Agents: Google Agent Development Kit (ADK) workflow, running Gemini models.",
      "Data: BigQuery, read through MCP Toolbox with fixed, reviewed SQL queries.",
      "Hosting: Google Cloud Run for the interface and the agent service.",
    ],
  },
  {
    title: "What it cannot tell you",
    body: [
      "Illness and insurance figures are modeled estimates, not counts.",
      "Distances are straight lines, not travel time.",
      "Free clinics and county clinics are not in any national list, so a closer option can exist.",
    ],
  },
];

/**
 * A short guide to the app for judges and new users: what it does, how
 * the agents hand off, the data and the tech stack.
 */
export function GuideScreen() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Guide</h1>
      {sections.map((section) => (
        <section key={section.title} className={styles.section}>
          <h2 className={styles.heading}>{section.title}</h2>
          {section.body.map((paragraph) => (
            <p key={paragraph} className={styles.paragraph}>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}

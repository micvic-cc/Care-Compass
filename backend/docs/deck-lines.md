# Deck and video lines

Lines for the pitch deck and the pitch video, in slide order. Every number here was
computed from the lab project's tables by the team's own code on 2026-12-08.

## 1. The finding

**In Fulton County, our own priority formula failed our own audit.**

It sends the van to four Atlanta neighborhoods. Among residents of the highest-need
tracts, it reaches Hispanic or Latino residents at 0.41 of their share of need
(2,938 ± 992 of 21,351). Our guide is 0.80.

Three of our four defensible rankings breach the audit's guide in Fulton (computed by
code). None of the four does in the Bronx.

## 2. What we built, and for whom

Track: **siting**, with accountability and explanation behind it.

An outreach lead asks for next month's four Saturdays. She gets a Clinic Plan in about
90 seconds: a ranked list she decides from, what the data cannot tell her, who the plan
lands on, and a flyer in English and Spanish.

It runs on Cloud Run: the agents behind an API, and the chat and map in front of it. The
agents reach BigQuery only through Google's MCP Toolbox, with the SQL fixed in a file.

## 3. The rule forced the architecture

Race may not be a ranking input and must be an audit of the output. So one part of the
system has to see data the planner is denied, and must not share the planner's context.

- **Planner:** chooses an order between four rankings and argues for it. No tool it holds
  can read race or ethnicity.
- **Auditor:** the only agent with a tool that reads them. It gets the four stops and
  never the planner's argument.
- **Explainer:** writes for a person at a bus stop.

The audit can veto a plan but cannot steer the planner. A finding sent back to planning
would make race a ranking input by the back door.

## 4. The four questions

**Delete any one agent. Does the answer get worse?**

- Without the auditor, every ranking goes out unexamined, and in Fulton three of the
  four breach the guide. "Most people" reaches 8.9% of high-need residents (16,684 of
  187,502), and Black residents, who are 74% of that need, at 0.52 of their share.
- Without the planner, there are four defensible rankings and nobody choosing. Its order
  decides which plan is audited first and which calendar goes out.
- Without the explainer, nothing in the plan can be read by the people it is about.

**Show a key in `session.state` written by one agent and read by another.**

- `draft_plan`: written from the planner's choice, read by the auditor's tool.
- `audit_numbers`: written by the auditor's tool. Its count of residents near the stops
  with limited English and no home internet is carried into the explainer's brief.

**Show two agents whose instructions conflict.**

- Auditor: "Be cautious and exact. Cite every number you rely on... and give the margin
  of error where one is provided."
- Explainer: "No hedging. Never write 'may', 'might', 'could', 'approximately',
  'estimated', 'modeled'."

**Show the point where the system rejected its own first answer.**

- Fulton. In four of five test runs the planner's first choice was a ranking the
  auditor then rejected. Three times it was "Screenable conditions" (Hispanic or Latino
  residents reached at 0.44 of their share of need), and once our own priority score
  (0.41).
  The chat shows the rejection, and the plan says "This is not the planner's first choice".
- "Cannot get there" is the one Fulton ranking inside the guide (lowest group: 0.87).

## 5. Measured, surveyed, modeled

| Kind | Figures | Source |
|---|---|---|
| Modeled estimate, census tract | Uninsured adults 18 to 64, diabetes, high blood pressure, checkups, lack of transportation | CDC PLACES 2025 |
| Survey estimate, census tract | Households with no vehicle, uninsured all ages, race and ethnicity (audit only, with margins of error) | CDC SVI 2022, ACS 2018-2022 |
| Measured | Straight-line distance from a tract's center to a federal clinic | HRSA, CMS |
| Not a neighborhood figure | Air quality (12 km grid), respiratory illness (multi-county region) | Reported, never ranked on |

## 6. What we checked

- **Every figure the agents write is checked by code against their tool output.** Last
  runs: Bronx 68 of 68, Fulton 136 of 136. On one Fulton run it held a flyer: the English
  answer made a comparison the Spanish one left out. It proves a figure exists in the
  data, not that it is used well.
- **Distance counts clinics inside the county only, so we measured the effect.** 62 of
  326 Fulton tracts have a closer safety-net clinic over the county line, by up to
  20.2 km. No suggested stop is among them. Three alternates are, and the plan says so.

## 7. What it cannot do

- We did not load the CDC PLACES confidence intervals. Two rates within 3 points are
  treated as the same, which is a stand-in, not a test.
- The planner's first choice varies between runs on the same data. The audit result does
  not: it is computed by code.
- Data vintages are labels in code, not a manifest read from the load.
- The flyer leaves place, date and cost blank, because no data confirms them.
- The clinic list is federal only. Free and county clinics are missing, so every
  distance is an upper bound.
- The eval cases were not re-run after the last prompt and tool changes.

## 8. Next

A field-report agent: the nurse practitioner talks to it on the drive back, and its
record tells the planner and the auditor where they were wrong about a specific street.

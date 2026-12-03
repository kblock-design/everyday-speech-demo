# District setup, from contract to classroom

A working concept by Karah Block for the Senior Product Manager role at Everyday Speech. It shows one way a district admin could get from a signed contract to educators using the product, without needing help from Support.

This is a portfolio piece. It is not affiliated with Everyday Speech and uses none of their code, logo, artwork or data. The blue palette and Lexend typeface follow the feel of their public website so the concept sits naturally next to their product.

## What it does

1. **Get started.** How long setup takes, your licenses and first day of school, and what to have handy.
2. **Add your staff.** Upload a real CSV or Excel file, or run a sample Clever or ClassLink sync. The roster is checked in your browser and problems become a short fix list: likely duplicates, bad emails, job titles it can't place, missing roles, missing schools, and emails outside the district. Each one is fixed in place, with undo.
3. **Hand out licenses.** By role, counted from the real roster. Going over the license count shows a warning and blocks the next step.
4. **Choose sign-in.** A simulated test with a pass and a failure path.
5. **Send invites.** Schedule them or send today, see a readiness checklist and export the cleaned roster.

Every step has a "Why it works this way" panel: the thinking, what I'd measure, and what I'd ask Support and Customer Success first.

## What is real and what is not

- Real: file parsing, column matching, every validation rule, the fix list, license math, dates, saved progress, CSV export.
- Simulated: Clever and ClassLink (they load `data/sample-roster.csv`), the sign-in test, and invites. Nothing is sent anywhere. There is no backend and no analytics.

## Run it locally

```
node tools/serve.js
```

Then open http://localhost:4173. Any static server works. Opening `index.html` straight from the folder mostly works too, but the sample sync needs a server.

## Files

- `index.html`, `styles.css`: the page and its look
- `roster.js`: reading a roster, matching columns, checks and the fix list (no page code, so it can be tested alone)
- `app.js`: the five steps, saved state and screens
- `data/sample-roster.csv`: 159 sample rows with problems built in
- `tools/serve.js`: a tiny local server

Libraries, loaded from a CDN at pinned versions: Papa Parse 5.4.1 for CSV, and SheetJS 0.20.3 for Excel (loaded only when an Excel file is chosen).

## Hosting

Static files only, so GitHub Pages works as is: push to a repo and turn on Pages for the main branch.

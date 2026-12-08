# Decisions, conflicts and scope

## Scope: what Phase 1 is and is not

**Built:** project foundation; Supabase schema and storage; Claude client configuration; the prototype's pages as a React app wired to real APIs; manual versions of the human steps (write and approve a JD, add resumes, shortlist, record interviews and feedback, decide, decline with an approval, pause switch, history).

**Not built, on purpose:** sign-in and user accounts (everyone is "the hiring team"); AI agents or orchestration; resume parsing, scoring or ranking; automated scheduling, reminders, emails or job-portal publishing; Apify / LinkedIn discovery; poster generation; trusted mode; the PRD's monthly fairness audit and evaluation suites.

## Conflicts and gaps found, and how each was resolved

| # | Where | Conflict | Resolution in Phase 1 |
| --- | --- | --- | --- |
| 1 | Prototype vs boundary | The prototype shows scores, "Good match" labels, a score breakdown and "the assistant read your resume". Scoring is out of scope | Removed all scores, match labels and resume quotes. Cards show state, source and next step |
| 2 | Prototype vs boundary | "Write the job description" implied AI writing and rewriting | Drafts come from a deterministic template (`jd.template.js`). People edit and approve. "Rewrite" became "Edit wording" and "Start a new version". AI JD writer is a marked seam |
| 3 | Prototype vs boundary | Interview booking auto-picked an interviewer and slot; decline "sent" emails; the home page showed invented metrics | Booking is a form where a person records an interview they arranged. Decline creates a draft and an approval; nothing is sent. Home shows real counts only |
| 4 | PRD vs prototype | PRD states: Applied, Screened out, Shortlisted, Round 1 scheduled, Round 1 done, Advanced, Rejected, Round 2 scheduled, Handed to humans. Prototype had eight differently named states | The database uses the PRD's names; the UI maps them to plain language (`lib/constants.js`). `screened_out` exists but nothing sets it yet |
| 5 | PRD vs workflow diagram | The diagram has no Amplify stage (poster, social posts, referral links) or publishing step that the PRD has as stages 1 and 2 | Out of scope for Phase 1. The prototype's fake "Social posts" approval was removed |
| 6 | PRD vs prototype | PRD Round 1 = the top 6 ranked candidates. The prototype let HR shortlist anyone | Shortlisting stays a human choice with no cap, since ranking does not exist yet. Revisit with the Screener |
| 7 | PRD vs request | The PRD's non-goals exclude scraping candidate social profiles; the request lists Apify as future | The UI keeps the "People who may fit" slot as an inert "Not turned on" panel and the wizard's "Candidate profiles" step shows the same. **Needs a separate compliance and product decision** before any build. No profile data or fake profiles are stored or shown |
| 8 | Earlier UI instruction vs workflow | The workflow diagram has three steps (role input, generate JD with approval loop, suggest candidate profile); the UI later gained a wizard step for profiles | Three steps: About the role, Job description, Candidate profiles. The ideal candidate section was removed on request. The last step is a placeholder |
| 9 | PRD | PRD says decline emails need approval "in a batch" and that human approvers include Paras, Muktida, Neeraj | One approvals inbox with "Approve all". With no sign-in, anyone using the app can approve; named approvers come with authentication |
| 10 | PRD | Candidate consent record is required | `candidates.consent_at` exists but is not captured (there is no candidate-facing application page yet). The UI says candidates agreed when they applied; confirm this wording with legal |
| 11 | Prototype | The prototype's "second interview approval" and "social posts" example approvals | Only real approval types exist: `jd` and `rejection_message` |
| 12 | Provided file | `Hiring Assistant.html` in Downloads is a saved copy of the published artifact page, not source | The latest source was used: the project's own `index.html`, now archived at `legacy/hiring-assistant-prototype.html` |

## Agents

- **JD Writer (built).** `server/src/agents/jdWriter/`. The first draft is written right after the role is saved and streamed to the screen as it is written (server-sent events; the model's partial tool input is shown section by section). A new version is written when a person asks for changes. One Claude call returns a job description and 5 to 8 weighted criteria plus objective knock-outs through a single structured tool; the output is validated with Zod, then a deterministic quality gate checks wording, years asked for, missing sections and weights (total 100, knock-outs weight 0). Blocking issues get one repair call; the cap is 2 model calls per draft. Anything still wrong is shown to the person next to the draft, never hidden.
- **Grounding.** The agent reads `server/src/agents/context/*.md` (company overview, tone guide, past JDs). It lists the files it used, drops any it names that do not exist, and is told never to invent company facts. The folder holds the company overview and one file per team, scraped from pragyaa.io and the team sites; only the selected team's file is loaded.
- **Safe failure.** If Claude is not configured or errors, the old deterministic template is used and the draft says so, so hiring is never blocked. Every draft writes an audit event (agent, model, files used, issue codes, attempts).
- **The brief is untrusted data.** It is wrapped in tags and the model is told not to follow instructions inside it.
- **Forced tool choice is not used** because the configured model rejects it; the prompt asks for the tool and the reply is validated.
- **Profile Finder (built, always on).** `server/src/agents/profileSuggester/`. Uses Apify (`data-slayer/linkedin-people-search`) to find public profiles that may fit a role. The PRD excludes scraping candidate social profiles and says it needs a separate legal and product decision, the team decided to treat Apify as an acceptable route and removed the on/off switch and the legal confirmation. LinkedIn's terms prohibit automated scraping and data-protection rules still apply, so that risk sits with the company. Flow: the agent proposes a search from the approved JD; a person edits and approves it; only then is Apify called (capped results and searches per day). Fairness: search terms and reasons are checked against protected attributes (age, gender, marital status, religion, caste, looks); the rating step sees no names or photos. Only name, headline, place and the public link are stored. Profile links are accepted only if they are `https://…linkedin.com/in/…`. Nobody is ever contacted, and nothing is imported as a candidate. Every search is recorded in History with the query and estimated cost. Actor-specific input and output live in `adapter.js` only.
- **Not built yet:** Publisher, Amplifier, Screener (and Redactor), Scheduler, Analyst.

## Technical decisions

- **JavaScript, not TypeScript.** Keeps Phase 1 small and fast to read. Zod validates every input at the API boundary. Moving to TypeScript later is mechanical (the module layout does not change).
- **Express 5.** Rejected promises in async handlers reach the error handler without wrapper code.
- **API in front of Supabase, not direct browser access.** Business rules (state machine, approvals, pause, audit) must not be bypassable from the browser. Hence RLS on with no policies.
- **Service-role key on the server only.** The browser holds no Supabase key at all.
- **No authentication in Phase 1 (by request).** An earlier version had Supabase Auth and roles; both were removed. Consequences: no user tables, no `created_by` / `decided_by` columns, audit entries say "Hiring team", and **the API must not be exposed publicly**. The seam to replace is `server/src/middleware/actor.js`.
- **State machine as data** (`domain/applicationStates.js`). Pure and unit tested, so the future orchestrator reuses it.
- **Audit log from day one.** The PRD makes "everything is logged" a launch requirement; retrofitting is painful.
- **JD body as `jsonb`, criteria as rows.** The wording changes shape often; criteria will be queried and joined by the Screener.
- **Prototype CSS reused verbatim** (`styles/app.css`) so the React app looks exactly like the approved design. Splitting it into component styles is a later cleanup.
- **TanStack Query, refetch-all after actions.** Small data; simpler and safer than manual cache edits.
- **Claude seam.** `lib/claude.js` (client) and `ai.service` (`complete()` for text, `structured()` for tool-shaped answers). Model ID is configurable (`CLAUDE_MODEL`). The JD Writer is the first caller.
- **JD downloads generated in the browser** (PDF and .docx, no libraries) so there is no server cost or extra dependency.
- **Resumes: PDF, DOC, DOCX, 10 MB, 20 per upload.** Duplicate = same name within a role (derived from the file name, editable details later). Real de-duplication by email/phone belongs with parsing.

## Known limitations

- Candidate names come from file names. Email and phone are read from PDF and DOCX resumes (simple pattern matching, not AI; old .doc files are not read) when uploaded, and for older candidates when the drawer is opened; people can edit them and edits are never overwritten.
- Word resumes cannot be previewed inline (PDFs can).
- HTML5 drag and drop does not work on touch screens; arrow keys and the candidate drawer do.
- No sign-in: the API is open to anyone who can reach it.
- No pagination; fine for tens of roles and hundreds of candidates.
- No automated tests for the Supabase-backed services yet (see next steps).

## Open questions for the product owner

1. When authentication arrives, who are the approvers (the PRD names Paras, Muktida, Neeraj), and should interviewers get a scorecard-only login?
2. Retention (PRD proposes 12 months) and deletion-on-request: build an admin delete before real candidate data is stored?
3. Legal review of the candidate-consent wording and the Apify/LinkedIn question (conflict 7).
4. Which calendar suite (Microsoft 365 or Google) and mail provider, so Phase 2 integrations can be planned.

## Suggested next steps

1. Run the first-run checklist in `SETUP.md` against a real Supabase project and fix anything found.
2. Add integration tests that run the services against a local Supabase stack (CLI + Docker).
3. Authentication and roles (Supabase Auth is the natural fit); restore `created_by` / `decided_by` columns.
4. Candidate application page with consent capture.
5. Then the PRD's Phase 1 items: JD writer agent (using the seams above), publisher and poster.

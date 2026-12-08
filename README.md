# apply-runner

A terminal tool that fills job application portals from a local application queue. It opens the job in a browser and fills each form page as the applicant reaches it. It never presses **Save and Continue** or **Submit**: the applicant checks each page and moves on.

Supported portals:

- **Workday** (`*.myworkdayjobs.com`, `*.myworkdaysite.com`)
- **NUS TalentConnect** (`nus-talentconnect.app.kinobi.asia`)

## What it fills

| Workday page | Filled |
|---|---|
| Job page | Apply, then Apply Manually |
| My Information | How did you hear, worked here before, name, address, email, phone |
| My Experience | Work experience, education, websites, LinkedIn, CV upload |
| Application Questions, Disclosures, Self Identify | Nothing. Eligibility and legal answers stay with the applicant |
| Review | Nothing. Shows a reminder to check and submit |

| TalentConnect page | Filled |
|---|---|
| Job page | Easy Apply. Jobs the applicant's internship programme has not approved are flagged "Not eligible" |
| Application form | Upload Your Resume, then the CV and cover letter through each "Upload New" popup (pressing the popup's Save when it has one), then each `extraDocuments` file through "Upload Document". Motivation and the declaration tick stay with the applicant |

After each page, the terminal lists what was filled, what failed and what needs a manual answer. Field values are never printed.

## Safety

- Never clicks Submit or the next-page button. A guard refuses any click on a button whose text or id looks like one.
- Fills only pages on the recipe's own hosts, over https. A redirect elsewhere gets nothing.
- Uploads only regular PDF files under 10 MB from inside the chosen queue folder. Symlinks and paths that leave the folder are refused.
- Stores no passwords. Sign-in happens in the browser, and the browser profile folder is readable by its owner only.
- Security checks (for example Cloudflare) are left to the applicant to complete.
- The profile lives outside the repo (`~/.config/apply-runner/profile.json`). The tool warns when other users can read it.

## Setup

Needs Node 22 or newer and pnpm.

```bash
pnpm install
pnpm exec playwright install chromium
mkdir -p ~/.config/apply-runner
cp profile.example.json ~/.config/apply-runner/profile.json
chmod 600 ~/.config/apply-runner/profile.json
```

Then edit the profile. `extraDocuments` lists PDFs sent with every application where the portal has a box for them (for example a testimonial). Dates use `YYYY-MM`, and `"to": "present"` ticks "I currently work here".

### Queue layout

`queueDir` in the profile points at a folder with one sub-folder per application:

```
Queue/
  Acme - Software Engineer Intern/
    Application.md            header lines, then free notes
    Alex Tan - CV.pdf         uploaded as the CV
    Alex Tan - Cover Letter.pdf
```

`Application.md` starts with `key: value` lines. The `apply` line picks the portal:

```
company: Acme
role: Software Engineer Intern
apply: portal https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/Singapore/Intern_R123
deadline: Rolling
```

## Use

```bash
pnpm start
```

1. Pick an application from the list (only ones on a supported portal are shown).
2. The browser opens on the job. Sign in when asked. Logins are kept for next time.
3. Each page fills as it opens. Check it, then press Save and Continue in the browser.
4. Keys in the terminal: `f` fills the page again, `v` opens the CV and cover letter being sent, `s` saves the page's structure (for fixing a recipe), `d` lists the form fields, `q` quits.

## Development

```bash
pnpm check        # typecheck, lint, tests
pnpm test         # tests only (runs headless Chromium against mock pages)
```

| Path | What it is |
|---|---|
| `src/config/` | Profile schema (zod) and file locations |
| `src/queue/` | Reads application folders and picks upload-safe PDFs |
| `src/fill/` | Field actions (text, dropdown, date, upload, safe click) and the fill report |
| `src/recipes/` | One folder per portal. `registry.ts` lists them |
| `src/runner/` | Watches the browser and runs each page once |
| `src/browser/` | Opens the browser with a persistent profile |
| `src/cli/` | Terminal interface |
| `test/fixtures/` | Mock portal pages for tests |

### Adding a portal

1. Create `src/recipes/<portal>/` with a `Recipe` (see `src/recipes/types.ts`): `matches` checks the host, `detectStep` names the current page, `runStep` fills it with a `Filler`.
2. Find fields by visible label first, with ids as fallbacks, as `src/recipes/workday/selectors.ts` does.
3. Add it to `src/recipes/registry.ts` and add a mock page under `test/fixtures/`.

The `d` key helps when a portal changes: it lists each field's label and id on the open page.

For a portal behind a sign-in, `inspect` captures its form structure:

```bash
pnpm start inspect https://portal.example.com/jobs/123
```

Sign in, open the apply form, press `s`. A JSON snapshot (labels, field types, ids, button names; never typed values or query strings) is saved to `~/.local/share/apply-runner/snapshots/`, readable by its owner only.

## License

MIT. See [LICENSE](LICENSE).

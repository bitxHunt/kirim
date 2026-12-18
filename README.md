# apply-runner

A terminal tool that fills job application portals from a local application sheet (a CSV file). It opens the job in a browser and fills each form page as the applicant reaches it. It never presses **Save and Continue** or **Submit**: the applicant checks each page and moves on.

Supported portals:

- **NUS TalentConnect** (`nus-talentconnect.app.kinobi.asia`)
- **Workday** (`*.myworkdayjobs.com`, `*.myworkdaysite.com`): coming soon

## What it fills

| TalentConnect page | Filled                                                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Job page           | Easy Apply. Jobs the applicant's internship programme has not approved are flagged "Not eligible"                                                                                                                                                                   |
| Application form   | Upload Your Resume, then the CV and cover letter through each "Upload New" popup, then each supporting document through "Upload Document" (pressing the popup's Save or Upload). The motivation box per the settings. The declaration tick stays with the applicant |

Planned for Workday (in the code, not yet confirmed on live sites):

| Workday page                                      | Filled                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| Job page                                          | Apply, then Apply Manually                                        |
| My Information                                    | How did you hear, worked here before, name, address, email, phone |
| My Experience                                     | Work experience, education, websites, LinkedIn, CV upload         |
| Application Questions, Disclosures, Self Identify | Nothing. Eligibility and legal answers stay with the applicant    |
| Review                                            | Nothing. Shows a reminder to check and submit                     |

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
./install.sh            # dependencies, Playwright's Chromium, and `apply-runner` in ~/.local/bin
mkdir -p ~/.config/apply-runner
cp profile.example.json ~/.config/apply-runner/profile.json
chmod 600 ~/.config/apply-runner/profile.json
```

Then edit the profile. Dates use `YYYY-MM`, and `"to": "present"` ticks "I currently work here".

### Queue layout

Optional: prepared documents for single jobs. `queueDir` in the profile points at a folder with one sub-folder per application:

```
Queue/
  Acme - Software Engineer Intern/
    Application.md            header lines, then free notes
    Alex Tan - CV.pdf         uploaded as the CV
    Alex Tan - Cover Letter.pdf
    Cover Letter.typ          optional: source for the motivation text
    Motivation.md             optional: this job's motivation text
```

`Application.md` starts with `key: value` lines. The `apply` line picks the portal:

```
company: Acme
role: Software Engineer Intern
apply: portal https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/Singapore/Intern_R123
deadline: Rolling
payment: SGD 1,200 / month
period: May to Aug 2027
documents: Transcript.pdf, Portfolio.pdf
```

`documents:` (optional) names extra PDFs in the same folder to send with this job only.

## Commands

| Command                                    | What it does                                                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apply-runner`                             | Menu of queued applications on supported portals. Returns to the menu after each job until Quit                                                                             |
| `apply-runner apply <words>`               | Fills the application matching the words (company, role or folder name). `-y` skips the confirm                                                                             |
| `apply-runner list` (`ls`)                 | Table of applications still to send. `--status applied` (or `skipped`, `all`), `--portal talentconnect`, `--supported` to leave out ones sent by hand, `--json` for scripts |
| `apply-runner mark <state> <words>`        | Corrects a row: `applied` (with `--at "2026-01-31 14:05"`), `open` or `skipped` (with `--reason closed`)                                                                    |
| `apply-runner add`                         | Adds a row: `--company`, `--position`, `--link`, `--payment`, `--period`, `--deadline`                                                                                      |
| `apply-runner sheet`                       | Opens the application sheet                                                                                                                                                 |
| `apply-runner config`                      | Interactive menu: which optional fields to fill, and with what                                                                                                              |
| `apply-runner config show` / `config path` | Print the settings, or where the files live                                                                                                                                 |
| `apply-runner inspect [url]`               | Save a signed-in portal page's form structure (see below)                                                                                                                   |
| `apply-runner --help` / `--version`        | Help for any command (`apply-runner help list`)                                                                                                                             |

Before the browser opens, `apply` shows exactly what will be sent: each file, the motivation text's start, and where each came from.

While filling: `m` goes back to the job menu (the browser stays open and signed in), `f` fills the page again, `v` opens the CV and cover letter being sent, `s` saves the page's structure (for fixing a recipe), `d` lists the form fields, `q` quits.

Exit codes: `0` success, `1` error, `2` usage error (unknown option, or an interactive command run without a terminal).

## Application sheet

`~/.local/share/apply-runner/applications.csv` is the list of jobs. `apply-runner sheet` opens it in the default spreadsheet app. Rows can be typed by hand, added with `apply-runner add`, or collected by a script or an AI tool.

| Column                          | Meaning                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `company`, `position`           | Required                                                                             |
| `payment`, `period`, `deadline` | Free text                                                                            |
| `link`                          | Page to apply on. It decides the portal                                              |
| `applied`                       | `TRUE` or `FALSE`. Ticked by the tool once the portal shows the application was sent |
| `applied_at`                    | Singapore time, `YYYY-MM-DD HH:MM`. Empty when unknown                               |
| `skip`                          | Why a job was dropped, for example `closed`. Empty for a live one                    |
| `folder`                        | Queue folder with this job's CV and cover letter, filled in automatically            |

Other columns are kept as they are. The tool fills only empty cells, apart from `applied`, `applied_at` and `skip`. A job without its own folder is sent with `defaultCv` from the settings.

If the form was open but no confirmation was recognised, the tool asks whether the application was sent. Save and close the spreadsheet before running the tool, so neither overwrites the other. A file that cannot be read safely is reported and left untouched.

## Settings

`~/.config/apply-runner/settings.json` decides the optional TalentConnect fields. `apply-runner config` edits it; a missing file means the defaults.

| Field                 | Default      | Options                                                                                                  |
| --------------------- | ------------ | -------------------------------------------------------------------------------------------------------- |
| `resume`              | on           | on / off                                                                                                 |
| `coverLetter`         | on           | on / off                                                                                                 |
| `motivation`          | off          | `off`, `cover-letter` (the job's cover letter body), `text` (same text every time), `file` (a text file) |
| `supportingDocuments` | on, no files | on / off, plus up to 5 PDFs sent with every application                                                  |

`defaultCv` (top level, optional) is the path of the CV for jobs without their own.

A job's own `Motivation.md` (or `.txt`) and `documents:` line always win over these settings. The declaration tick and Submit are never automated.

## Development

```bash
pnpm check        # typecheck, lint, tests
pnpm test         # tests only (runs headless Chromium against mock pages)
```

| Path               | What it is                                                                   |
| ------------------ | ---------------------------------------------------------------------------- |
| `src/config/`      | Profile schema (zod) and file locations                                      |
| `src/settings/`    | Per-portal fill settings (zod), atomic save                                  |
| `src/plan/`        | Combines settings and a job's files into what gets sent                      |
| `src/store/`       | Reads and writes the application sheet (CSV)                                 |
| `src/queue/`       | Reads application folders and picks upload-safe PDFs                         |
| `src/fill/`        | Field actions (text, dropdown, date, upload, safe click) and the fill report |
| `src/recipes/`     | One folder per portal. `registry.ts` lists them                              |
| `src/runner/`      | Watches the browser and runs each page once                                  |
| `src/browser/`     | Opens the browser with a persistent profile                                  |
| `src/cli/`         | Command-line interface (`commander`), one file per command in `commands/`    |
| `bin/apply-runner` | Launcher that `install.sh` links into `~/.local/bin`                         |
| `test/fixtures/`   | Mock portal pages for tests                                                  |

### Adding a portal

1. Create `src/recipes/<portal>/` with a `Recipe` (see `src/recipes/types.ts`): `matches` checks the host, `detectStep` names the current page, `runStep` fills it with a `Filler`.
2. Find fields by visible label first, with ids as fallbacks, as `src/recipes/workday/selectors.ts` does.
3. Add it to `src/recipes/registry.ts` and add a mock page under `test/fixtures/`.

The `d` key helps when a portal changes: it lists each field's label and id on the open page.

For a portal behind a sign-in, `inspect` captures its form structure:

```bash
apply-runner inspect https://portal.example.com/jobs/123
```

Sign in, open the apply form, press `s`. A JSON snapshot (labels, field types, ids, button names; never typed values or query strings) is saved to `~/.local/share/apply-runner/snapshots/`, readable by its owner only.

## License

MIT. See [LICENSE](LICENSE).

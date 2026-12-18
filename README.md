# kirim

A terminal tool that fills job application forms from a local CSV sheet. It opens the job in a browser and fills each page as the applicant reaches it.

**Portals:** NUS TalentConnect. Workday is coming soon.

## Setup

Needs Node 22+ and pnpm.

```bash
./install.sh
mkdir -p ~/.config/kirim
cp profile.example.json ~/.config/kirim/profile.json
chmod 600 ~/.config/kirim/profile.json
```

Then edit `profile.json`.

## Usage

```bash
kirim add               # add a job to the sheet
kirim                   # pick a job from the menu and fill it
kirim apply acme        # fill one job by name
kirim list              # jobs still to send
kirim mark applied acme # correct a job's status
kirim sheet             # open the sheet
kirim config            # choose which optional fields to fill
```

`kirim help <command>` lists every option.

## Files per job (optional)

`queueDir` in the profile points at a folder with one sub-folder per job. Jobs without one use `defaultCv` from the settings.

```
Queue/
  Acme - Software Engineer Intern/
    Application.md
    Alex Tan - CV.pdf
    Alex Tan - Cover Letter.pdf
    Motivation.md             optional
```

`Application.md` starts with these lines (`documents` is optional):

```
company: Acme
role: Software Engineer Intern
apply: portal https://nus-talentconnect.app.kinobi.asia/jobs/123
documents: Transcript.pdf
```

## Safety

- Never clicks Submit, and fills only the portal's own pages over https.
- Uploads only PDFs under 10 MB from the job's folder or the settings.
- Stores no passwords. Sign-in happens in the browser.
- Keeps the profile and sheet on the local machine, outside the repo.

Close the spreadsheet before running kirim, so neither overwrites the other.

## Development

`pnpm check` runs the type check, lint and tests. Each portal is a folder in `src/recipes/`, listed in `registry.ts`. `kirim inspect <url>` saves a page's form structure to help build a new one.

## License

MIT

Any suggestions are welcome.

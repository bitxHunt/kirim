import type { Locator } from "playwright";
import type { Education, Experience, Profile } from "../../config/profile.js";
import type { Filler } from "../../fill/filler.js";
import { firstVisible } from "../../fill/locate.js";
import type { QueueEntry } from "../../queue/queue.js";
import {
  checkbox,
  dropdown,
  monthYear,
  section,
  textArea,
  textInput,
  workday,
} from "./selectors.js";

const ENTRY_TIMEOUT_MS = 4_000;

type FillEntry<T> = (fill: Filler, scope: Locator, item: T, name: string) => Promise<void>;

/** The "My Experience" page: work, education, websites, LinkedIn and the CV. */
export async function fillMyExperience(
  fill: Filler,
  profile: Profile,
  entry: QueueEntry,
): Promise<void> {
  const { links } = profile.applicant;
  await fillSection(fill, { title: "Work Experience" }, profile.experience, fillWork);
  await fillSection(fill, { title: "Education" }, profile.education, fillEducation);
  await fillSection(
    fill,
    { title: "Websites?", label: "Website" },
    [links.github, links.website].filter((url): url is string => url !== undefined),
    fillWebsite,
  );
  await fill.text(
    "LinkedIn",
    textInput(fill.page, /linkedin/i, {
      suffix: ["linkedInAccount"],
      automation: ["linkedinQuestion"],
    }),
    links.linkedin,
  );
  await fill.upload("CV", workday.fileInput(fill.page), entry.documents.cv);
}

/**
 * Makes sure the section has one entry per item (clicking Add as needed),
 * then fills each entry in order. Entries already on the form, for example
 * from a previous application, are filled over rather than duplicated.
 */
async function fillSection<T>(
  fill: Filler,
  names: { readonly title: string; readonly label?: string },
  items: readonly T[],
  fillEntry: FillEntry<T>,
): Promise<void> {
  const { title, label = title } = names;
  if (items.length === 0) return;
  const s = section(fill.page, title);
  if (!(await s.container.count())) {
    fill.report.add(label, "skipped", "section not on this page");
    return;
  }

  for (let have = await s.headings.count(); have < items.length; have++) {
    const added = await fill.click(`${label}: Add`, s.addButton);
    if (!added || !(await waitForCount(s.headings, have + 1))) {
      fill.report.add(`${label} ${have + 1}`, "failed", "could not add an entry");
      break;
    }
  }

  const have = await s.headings.count();
  for (let i = 0; i < Math.min(have, items.length); i++) {
    const name = `${label} ${i + 1}`;
    const scope = await firstVisible(s.entry(i));
    const item = items[i];
    if (!scope || item === undefined) {
      fill.report.add(name, "failed", "entry not found");
      continue;
    }
    await fillEntry(fill, scope, item, name);
  }
  if (have > items.length) {
    fill.report.add(
      label,
      "manual",
      `${have - items.length} extra entries on the form: check them`,
    );
  }
}

const fillWork: FillEntry<Experience> = async (fill, scope, job, name) => {
  await fill.text(
    `${name}: job title`,
    textInput(scope, /^\s*job title/i, { suffix: ["jobTitle"], automation: ["jobTitle"] }),
    job.title,
  );
  await fill.text(
    `${name}: company`,
    textInput(scope, /^\s*company/i, { suffix: ["companyName"], automation: ["company"] }),
    job.company,
  );
  await fill.text(
    `${name}: location`,
    textInput(scope, /^\s*location/i, { suffix: ["location"], automation: ["location"] }),
    job.location,
  );
  const current = job.to === "present";
  // Tick this before the end date: ticking it hides the "To" field.
  await fill.checkbox(
    `${name}: currently work here`,
    checkbox(scope, /currently work here/i, ["currentlyWorkHere"]),
    current,
  );
  const from = monthYear(scope, /^\s*from/i, "startDate");
  await fill.monthYear(`${name}: from`, from.month, from.year, job.from);
  if (!current) {
    const to = monthYear(scope, /^\s*to\b/i, "endDate");
    await fill.monthYear(`${name}: to`, to.month, to.year, job.to);
  }
  await fill.text(
    `${name}: description`,
    textArea(scope, /description/i, ["roleDescription"]),
    job.description,
  );
};

const fillEducation: FillEntry<Education> = async (fill, scope, school, name) => {
  const schoolLabel = /^\s*school( or university)?/i;
  const schoolPicker = dropdown(scope, schoolLabel, { automation: ["school"] });
  // Some tenants list schools in a search box, others take free text.
  if (await firstVisible(schoolPicker)) {
    await fill.choose(`${name}: school`, schoolPicker, school.school);
  } else {
    await fill.text(
      `${name}: school`,
      textInput(scope, schoolLabel, { suffix: ["schoolName"], automation: ["school"] }),
      school.school,
    );
  }
  await fill.choose(
    `${name}: degree`,
    dropdown(scope, /^\s*degree/i, { suffix: ["degree"], automation: ["degree"] }),
    school.degree,
  );
  await fill.choose(
    `${name}: field of study`,
    dropdown(scope, /field of study/i, { suffix: ["fieldOfStudy"] }),
    school.fieldOfStudy,
  );
  await fill.text(
    `${name}: grade`,
    textInput(scope, /overall result|gpa|grade/i, {
      suffix: ["gradeAverage"],
      automation: ["gpa"],
    }),
    school.grade,
  );
  const from = monthYear(scope, /^\s*from/i, "firstYearAttended");
  await fill.monthYear(`${name}: from`, from.month, from.year, school.from);
  const to = monthYear(scope, /^\s*to\b/i, "lastYearAttended");
  await fill.monthYear(`${name}: to`, to.month, to.year, school.to);
};

const fillWebsite: FillEntry<string> = async (fill, scope, url, name) => {
  await fill.text(
    name,
    textInput(scope, /^\s*url/i, { suffix: ["url"], automation: ["website"] }),
    url,
  );
};

async function waitForCount(locator: Locator, count: number): Promise<boolean> {
  const deadline = Date.now() + ENTRY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if ((await locator.count()) >= count) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

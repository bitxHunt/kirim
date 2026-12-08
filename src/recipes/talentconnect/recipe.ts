import { basename } from "node:path";
import type { Page } from "playwright";
import { Filler } from "../../fill/filler.js";
import { type Candidates, firstVisible, waitForAny } from "../../fill/locate.js";
import { FillReport } from "../../fill/report.js";
import type { Planned } from "../../plan/plan.js";
import type { FillContext, Recipe, Step } from "../types.js";
import { documentField, talentConnect } from "./selectors.js";

const HOST = "nus-talentconnect.app.kinobi.asia";
const FORM_TIMEOUT_MS = 8_000;
const UPLOAD_TIMEOUT_MS = 20_000;

export const talentConnectRecipe: Recipe = {
  id: "talentconnect",
  name: "TalentConnect",

  matches: (url) => url.protocol === "https:" && url.hostname.toLowerCase() === HOST,

  async detectStep(page: Page): Promise<Step | undefined> {
    if (await firstVisible(talentConnect.notEligible(page))) {
      return {
        key: "not-eligible",
        kind: "manual",
        title: "Not eligible",
        hint: "Your internship programme has not approved this job, so TalentConnect blocks applying.",
      };
    }
    if (await firstVisible(talentConnect.submitted(page))) {
      return { key: "submitted", kind: "review", title: "Application sent" };
    }
    if (await firstVisible(talentConnect.form(page))) {
      return { key: "fill:form", kind: "fill", title: "Application form" };
    }
    const easyApply = await firstVisible(talentConnect.easyApply(page));
    if (easyApply) {
      // After applying, Kinobi keeps the button but disables or relabels it.
      const label = (await easyApply.innerText().catch(() => "")).trim();
      const applied =
        !(await easyApply.isEnabled().catch(() => true)) || /applied|withdraw/i.test(label);
      return applied
        ? {
            key: "already-applied",
            kind: "review",
            title: "Already applied",
            hint: "Nothing to fill.",
          }
        : { key: "start:job", kind: "start", title: "Job page" };
    }
    return undefined;
  },

  async runStep(step: Step, { page, plan }: FillContext): Promise<FillReport> {
    const report = new FillReport(step.title);
    const fill = new Filler(page, report);
    if (step.kind === "start") {
      const clicked = await fill.click("Easy Apply", talentConnect.easyApply(page));
      report.add(
        "Easy Apply",
        clicked ? "filled" : "failed",
        clicked ? undefined : "button not found",
      );
      return report;
    }

    await waitForAny(talentConnect.form(page), FORM_TIMEOUT_MS);
    await fill.checkbox("Resume type: upload", talentConnect.resumeTypeUpload(page), true);
    await uploadDocument(fill, "CV", "upload-resume", plan.cv);
    await uploadDocument(fill, "Cover letter", "upload-cover-letter", plan.coverLetter);
    for (const path of plan.supportingDocuments) await uploadSupportingDocument(fill, path);

    if (plan.motivation.use) {
      await fill.text("Motivation", talentConnect.motivation(page), plan.motivation.value);
    } else {
      const box = await firstVisible(talentConnect.motivation(page));
      if (box && !(await box.inputValue())) {
        report.add(
          "Motivation (required)",
          "manual",
          `${plan.motivation.reason}: write it yourself`,
        );
      }
    }
    const declaration = await firstVisible(talentConnect.declaration(page));
    if (declaration && !(await declaration.isChecked())) {
      report.add("Declaration", "manual", "tick it once you have re-read the job");
    }
    return report;
  },
};

/**
 * Uploads `path` through a popup with a Dropzone: opens it with `open`, drops
 * the file in, presses the popup's own Save or Upload when it has one, and waits until
 * `isShown` confirms the form lists the file.
 */
async function uploadThroughDialog(
  fill: Filler,
  field: string,
  open: Candidates,
  path: string,
  isShown: () => Promise<boolean>,
): Promise<void> {
  const { page, report } = fill;
  if (!(await fill.click(`${field}: open upload`, open))) {
    report.add(field, "failed", "upload button not found");
    return;
  }
  if (!(await waitForAny(talentConnect.dropzoneArea(page), FORM_TIMEOUT_MS))) {
    await page.keyboard.press("Escape");
    report.add(field, "failed", "upload box did not open");
    return;
  }
  await talentConnect.dropzoneInput(page).setInputFiles(path);

  // Some popups close by themselves once the file is in; others need Save or Upload.
  const done = await waitFor(async () => {
    if (await isShown()) return true;
    const save = talentConnect.dialogConfirm(page);
    if (
      (await save.isVisible().catch(() => false)) &&
      (await save.isEnabled().catch(() => false))
    ) {
      await save.click({ timeout: 5_000 }).catch(() => undefined);
    }
    return false;
  }, UPLOAD_TIMEOUT_MS);
  report.add(
    field,
    done ? "filled" : "manual",
    done ? undefined : "check the upload and press Save",
  );
}

/**
 * The CV or cover letter, through that field's "Upload New" popup. All CVs
 * share one file name, so an older upload with the same name is never picked
 * from the list: a fresh upload is always made.
 */
async function uploadDocument(
  fill: Filler,
  field: string,
  id: "upload-resume" | "upload-cover-letter",
  planned: Planned<string>,
): Promise<void> {
  const { page, report } = fill;
  if (!planned.use) {
    report.add(field, "skipped", planned.reason);
    return;
  }
  const path = planned.value;
  const target = documentField(page, id);
  if (!(await target.input.isVisible())) {
    report.add(field, "skipped", "not on this form");
    return;
  }

  const before = await target.input.inputValue();
  const name = stem(basename(path));
  await uploadThroughDialog(fill, field, target.uploadNew, path, async () => {
    const value = await target.input.inputValue().catch(() => "");
    const text = await target.input
      .locator("xpath=ancestor::*[contains(@class,'v-input')][1]")
      .innerText()
      .catch(() => "");
    return (value !== before && value.includes(name)) || text.includes(name);
  });
}

/** A testimonial or similar, through the form's "Upload Document" popup. */
async function uploadSupportingDocument(fill: Filler, path: string): Promise<void> {
  const { page, report } = fill;
  const field = `Document: ${basename(path)}`;
  const name = stem(basename(path));
  const listed = () =>
    talentConnect
      .formText(page, name)
      .isVisible()
      .catch(() => false);
  if (await listed()) {
    report.add(field, "unchanged");
    return;
  }
  if (!(await firstVisible(talentConnect.uploadDocument(page)))) {
    report.add(field, "skipped", "no Upload Document box on this form");
    return;
  }
  await uploadThroughDialog(fill, field, talentConnect.uploadDocument(page), path, listed);
}

/** File name without extension: portals often drop or change it. */
const stem = (name: string) => name.replace(/\.[^.]+$/, "");

async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

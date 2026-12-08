import { basename } from "node:path";
import type { Page } from "playwright";
import { Filler } from "../../fill/filler.js";
import { firstVisible, waitForAny } from "../../fill/locate.js";
import { FillReport } from "../../fill/report.js";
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
    if (await firstVisible(talentConnect.easyApply(page))) {
      return { key: "start:job", kind: "start", title: "Job page" };
    }
    return undefined;
  },

  async runStep(step: Step, { page, entry }: FillContext): Promise<FillReport> {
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
    await uploadDocument(fill, "CV", "upload-resume", entry.documents.cv);
    await uploadDocument(fill, "Cover letter", "upload-cover-letter", entry.documents.coverLetter);

    const motivation = await firstVisible(talentConnect.motivation(page));
    if (motivation && !(await motivation.inputValue())) {
      report.add(
        "Motivation (required)",
        "manual",
        "write it yourself, or paste from the cover letter",
      );
    }
    const declaration = await firstVisible(talentConnect.declaration(page));
    if (declaration && !(await declaration.isChecked())) {
      report.add("Declaration", "manual", "tick it once you have re-read the job");
    }
    return report;
  },
};

/**
 * Uploads through the field's "Upload New" dialog (a Dropzone), then checks
 * the field shows the file. All CVs share one file name, so an older upload
 * with the same name must never be picked from the list instead.
 */
async function uploadDocument(
  fill: Filler,
  field: string,
  id: "upload-resume" | "upload-cover-letter",
  path: string | undefined,
): Promise<void> {
  const { page, report } = fill;
  if (!path) {
    report.add(field, "skipped", "no file in queue folder");
    return;
  }
  const target = documentField(page, id);
  if (!(await target.input.isVisible())) {
    report.add(field, "skipped", "not on this form");
    return;
  }

  const before = await target.input.inputValue();
  if (!(await fill.click(`${field}: Upload New`, target.uploadNew))) {
    report.add(field, "failed", "no Upload New button");
    return;
  }
  if (!(await waitForAny(talentConnect.dropzoneArea(page), FORM_TIMEOUT_MS))) {
    await page.keyboard.press("Escape");
    report.add(field, "failed", "upload box did not open");
    return;
  }
  await talentConnect.dropzoneInput(page).setInputFiles(path);

  const name = basename(path);
  const shown = await waitFor(async () => {
    const value = await target.input.inputValue().catch(() => "");
    const text = await target.input
      .locator("xpath=ancestor::*[contains(@class,'v-input')][1]")
      .innerText()
      .catch(() => "");
    return (value !== before && value.includes(stem(name))) || text.includes(stem(name));
  }, UPLOAD_TIMEOUT_MS);
  report.add(
    field,
    shown ? "filled" : "manual",
    shown ? undefined : "uploaded, but check it is selected in the box",
  );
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

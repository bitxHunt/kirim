import type { Locator, Page } from "playwright";
import type { Candidates } from "../../fill/locate.js";

/**
 * NUS TalentConnect (Kinobi, a Vue + Vuetify app). Selectors come from
 * snapshots of the Easy Apply form taken with `apply-runner inspect`. The
 * `data-testid` and `data-tour` hooks are preferred; visible text follows.
 */

/** The form's document picker (`#upload-resume` or `#upload-cover-letter`). */
export function documentField(page: Page, id: "upload-resume" | "upload-cover-letter") {
  const input = page.locator(`input[id="${id}"]`);
  // The nearest ancestor that also holds this field's own "Upload New" button.
  const group = input.locator("xpath=ancestor::*[.//button[normalize-space()='Upload New']][1]");
  return {
    input,
    uploadNew: [group.getByRole("button", { name: "Upload New", exact: true })] as Candidates,
  };
}

export const talentConnect = {
  easyApply: (page: Page): Candidates => [
    page.locator('[data-tour="jobs.job-detail.easy-apply-button"]'),
    page.getByRole("button", { name: /^easy apply$/i }),
  ],
  /** Shown instead of Easy Apply when the user's programme has not approved the job. */
  notEligible: (page: Page): Candidates => [
    page.getByText(
      /not eligible to apply for this job|has not been approved by any internship programme/i,
    ),
  ],
  /** Present only once the application form is open. */
  form: (page: Page): Candidates => [
    page.locator('input[id="upload-resume"]'),
    page.locator('[data-testid="application-term-declaration"]'),
  ],
  resumeTypeUpload: (page: Page): Candidates => [
    page.locator('[data-testid="application-form-resume-type-upload"]'),
    page.getByRole("radio", { name: /upload your resume/i }),
  ],
  motivation: (page: Page): Candidates => [page.getByPlaceholder(/motivation for applying/i)],
  declaration: (page: Page): Candidates => [
    page.locator('[data-testid="application-term-declaration"]'),
  ],
  /** Dropzone's file input. Dropzone appends it to <body>, so take the newest. */
  dropzoneInput: (page: Page): Locator => page.locator("input.dz-hidden-input").last(),
  dropzoneArea: (page: Page): Candidates => [
    page.locator(".dropzone, .vue-dropzone, .dz-clickable").filter({ visible: true }),
    page.getByText(/drag .*(upload|drop)|drop .*file/i),
  ],
  /**
   * The open popup's confirm button ("Save" for CV and cover letter, "Upload"
   * for supporting documents). Scoped to the popup, so the page's own "Save"
   * job toggle and "Save As Draft" can never match.
   */
  dialogConfirm: (page: Page): Locator =>
    page
      .locator('.v-dialog--active, [role="dialog"]')
      .filter({ visible: true })
      .last()
      .getByRole("button", { name: /^\s*(save|upload)\s*$/i })
      .last(),
  uploadDocument: (page: Page): Candidates => [
    page.getByRole("button", { name: /^\s*upload document\s*$/i }),
  ],
  /** Text inside the application form only (not the job description). */
  formText: (page: Page, text: string): Locator =>
    page
      .locator("form, .v-form, [class*='application']")
      .filter({ has: page.locator('input[id="upload-resume"]') })
      .last()
      .getByText(text, { exact: false })
      .first(),
  submitted: (page: Page): Candidates => [
    page.getByText(/application (has been )?submitted|you have applied|successfully applied/i),
  ],
} as const;

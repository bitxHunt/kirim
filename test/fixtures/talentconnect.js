// Imitates the TalentConnect (Kinobi/Vuetify) job page and Easy Apply form,
// based on `apply-runner inspect` snapshots. Modes: "eligible", "not-eligible".
/* eslint-disable */
window.renderTalentConnect = (mode) => {
  if (mode === "not-eligible") {
    document.body.innerHTML = `<h2>Overview</h2><div class="v-alert">You are not eligible to apply for this job under your internship programme.
      This job has not been approved by any internship programme you are eligible for.</div>`;
    return;
  }
  document.body.innerHTML = `
    <h2>Overview</h2>
    <button data-tour="jobs.job-detail.easy-apply-button" class="v-btn">Easy Apply</button>
    <form id="form" hidden>
      <div role="radiogroup" class="v-input--radio-group__input">
        <span style="position:relative;display:inline-block;width:24px;height:24px">
          <input type="radio" id="r1" name="radio-210" data-testid="application-form-resume-type-upload" style="opacity:0;position:absolute;inset:0">
          <span class="ripple" style="position:absolute;inset:0"></span>
        </span>
        <label for="r1">Upload Your Resume</label>
      </div>
      <div class="v-input"><label for="upload-resume">Uploaded Resume</label>
        <input type="text" id="upload-resume" readonly placeholder="Select uploaded resume" value="">
        <button type="button" class="v-btn">Upload New</button></div>
      <div class="v-input"><label for="upload-cover-letter">Uploaded Cover Letter</label>
        <input type="text" id="upload-cover-letter" readonly placeholder="Select uploaded cover letter">
        <button type="button" class="v-btn">Upload New</button></div>
      <textarea placeholder="What is your motivation for applying for this job?" required></textarea>
      <label><input type="checkbox" data-testid="application-term-declaration">Please confirm that you have re-checked the job description</label>
      <button type="button" class="v-btn v-btn--disabled" disabled>Save As Draft</button>
      <button type="button" class="v-btn v-btn--disabled" disabled>Submit Application</button>
    </form>
    <div id="dialog" hidden role="dialog"><div class="dropzone">Drag or upload your file here</div>
      <button type="button" id="dialog-save" disabled>Save</button></div>
    <div id="doc-dialog" hidden role="dialog"><div class="dropzone">Drag or upload your file here</div>
      <button type="button" id="doc-upload" disabled>Upload</button></div>
    <div id="supporting"><button type="button" class="v-btn">Upload Document</button><ul id="docs"></ul></div>
    <button type="button" data-tour="jobs.job-detail.save-button">Save</button>`;
  document.getElementById("form").append(document.getElementById("supporting"));
  document
    .querySelector('[data-tour="jobs.job-detail.easy-apply-button"]')
    .addEventListener("click", () => (document.getElementById("form").hidden = false));
  document
    .querySelector('[data-tour="jobs.job-detail.save-button"]')
    .addEventListener("click", () => (window.jobSaved = true));
  document
    .querySelector(".ripple")
    .addEventListener("click", () => document.getElementById("r1").click());

  const dialog = document.getElementById("dialog");
  const save = document.getElementById("dialog-save");
  let onSave = null;
  // Opens the upload popup. `needsSave`: the file is only kept after Save (as for the cover letter).
  const openDialog = (needsSave, keep) => {
    dialog.hidden = false;
    save.disabled = true;
    const input = document.createElement("input");
    input.type = "file";
    input.className = "dz-hidden-input";
    input.style.display = "none";
    input.addEventListener("change", () =>
      setTimeout(() => {
        const name = input.files[0].name;
        if (!needsSave) {
          keep(name);
          dialog.hidden = true;
          return;
        }
        save.disabled = false; // enabled once the upload finishes
        onSave = () => {
          keep(name);
          dialog.hidden = true;
        };
      }, 200),
    );
    document.body.append(input);
  };
  save.addEventListener("click", () => onSave && onSave());
  const [resumeBtn, coverBtn] = document.querySelectorAll("form .v-input button");
  resumeBtn.addEventListener("click", () =>
    openDialog(false, (n) => (document.getElementById("upload-resume").value = n)),
  );
  coverBtn.addEventListener("click", () =>
    openDialog(true, (n) => (document.getElementById("upload-cover-letter").value = n)),
  );
  document.querySelector("#supporting button").addEventListener("click", () =>
    openDialog(true, (n) => {
      const li = document.createElement("li");
      li.textContent = n;
      document.getElementById("docs").append(li);
    }),
  );
};

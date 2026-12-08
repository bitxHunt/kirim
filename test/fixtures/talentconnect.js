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
    <div id="dialog" hidden><div class="dropzone">Drag or upload your file here</div></div>`;
  document
    .querySelector("[data-tour]")
    .addEventListener("click", () => (document.getElementById("form").hidden = false));
  let target;
  document.querySelectorAll("form .v-input button").forEach((button) =>
    button.addEventListener("click", () => {
      target = button.parentElement.querySelector("input");
      document.getElementById("dialog").hidden = false;
      const input = document.createElement("input");
      input.type = "file";
      input.className = "dz-hidden-input";
      input.style.display = "none";
      input.addEventListener("change", () =>
        setTimeout(() => {
          target.value = input.files[0].name; // Kinobi selects the new upload
          document.getElementById("dialog").hidden = true;
        }, 200),
      );
      document.body.append(input);
    }),
  );
};

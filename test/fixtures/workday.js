// Builds a small imitation of Workday's apply-flow markup for tests:
// formField-* wrappers with labels, listbox buttons, search prompts, segmented
// dates, and repeating sections with h4 entry headings and an Add button.
/* eslint-disable */
(() => {
  const h = (tag, attrs = {}, ...children) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "on") for (const [e, f] of Object.entries(v)) el.addEventListener(e, f);
      else el.setAttribute(k, v);
    }
    el.append(...children);
    return el;
  };
  let uid = 0;
  const wrap = (name, labelText, ...controls) => {
    const id = `f${++uid}`;
    controls[0]?.setAttribute?.("id", controls[0].id || id);
    return h(
      "div",
      { "data-automation-id": `formField-${name}` },
      h("label", { for: controls[0]?.id || id }, `${labelText}*`),
      ...controls,
    );
  };
  const text = (name, label, id) =>
    wrap(name, label, h("input", { type: "text", ...(id && { id }) }));
  const area = (name, label) => wrap(name, label, h("textarea"));
  const listbox = (name, label, options) => {
    const button = h("button", { type: "button", "aria-haspopup": "listbox" }, "Select One");
    const list = h(
      "ul",
      { role: "listbox", hidden: "" },
      ...options.map((o) =>
        h(
          "li",
          {
            role: "option",
            on: {
              click: () => {
                button.textContent = o;
                list.hidden = true;
              },
            },
          },
          o,
        ),
      ),
    );
    button.addEventListener("click", () => (list.hidden = false));
    return wrap(name, label, button, list);
  };
  const prompt = (name, label, options) => {
    const input = h("input", { type: "text" });
    const box = h("div", { "data-automation-id": "multiSelectContainer" }, input);
    const results = h("div");
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      results.replaceChildren(
        ...options
          .filter((o) => o.toLowerCase().includes(input.value.toLowerCase()))
          .map((o) =>
            h(
              "div",
              {
                "data-automation-id": "promptOption",
                on: {
                  click: () => {
                    box.append(h("span", {}, o));
                    input.value = "";
                    results.replaceChildren();
                  },
                },
              },
              o,
            ),
          ),
      );
    });
    return wrap(name, label, box, results);
  };
  const date = (name, label, yearOnly) =>
    wrap(
      name,
      label,
      ...(yearOnly ? [] : [h("input", { "aria-label": "Month" })]),
      h("input", { "aria-label": "Year" }),
    );
  const check = (name, label) => wrap(name, label, h("input", { type: "checkbox" }));
  const radios = (name, legend) =>
    h(
      "div",
      { "data-automation-id": `formField-${name}` },
      h(
        "fieldset",
        {},
        h("legend", {}, legend),
        h("label", {}, h("input", { type: "radio", name }), "Yes"),
        h("label", {}, h("input", { type: "radio", name }), "No"),
      ),
    );

  const repeating = (title, entryTitle, makeFields) => {
    const entries = h("div");
    const add = h("button", { type: "button" }, "Add");
    add.addEventListener("click", () => {
      const n = entries.children.length + 1;
      entries.append(
        h(
          "div",
          { role: "group" },
          h("h4", { id: `${title}-${n}` }, `${entryTitle} ${n}`),
          ...makeFields(),
        ),
      );
      add.textContent = "Add Another";
    });
    return h("div", { role: "group" }, h("h3", {}, title), entries, add);
  };

  const pages = {
    "My Information": () => [
      prompt("source", "How Did You Hear About Us?", ["LinkedIn", "Job Board"]),
      radios("candidateIsPreviousWorker", "Have you previously worked for this company?"),
      text("legalName--firstName", "First Name"),
      text("legalName--lastName", "Last Name"),
      text("address--addressLine1", "Address Line 1"),
      text("address--city", "City"),
      text("address--postalCode", "Postal Code"),
      wrap(
        "email",
        "Email",
        h("input", { type: "text", readonly: "", value: "account@example.com" }),
      ),
      listbox("phoneType", "Phone Device Type", ["Landline", "Mobile"]),
      text("phoneNumber", "Phone Number"),
    ],
    "My Experience": () => [
      repeating("Work Experience", "Work Experience", () => [
        text("jobTitle", "Job Title"),
        text("companyName", "Company"),
        text("location", "Location"),
        check("currentlyWorkHere", "I currently work here"),
        date("startDate", "From"),
        date("endDate", "To"),
        area("roleDescription", "Role Description"),
      ]),
      repeating("Education", "Education", () => [
        prompt("schoolItem", "School or University", ["Example University", "Other"]),
        listbox("degree", "Degree", ["Bachelor of Computing", "Diploma"]),
        prompt("field-of-study", "Field of Study", ["Computer Science", "Information Technology"]),
        text("gradeAverage", "Overall Result (GPA)"),
        date("firstYearAttended", "From", true),
        date("lastYearAttended", "To", true),
      ]),
      repeating("Websites", "Websites", () => [text("url", "URL")]),
      text("linkedin", "LinkedIn"),
      h("input", { type: "file", "data-automation-id": "file-upload-input-ref", hidden: "" }),
    ],
  };

  window.renderWorkday = (step) => {
    document.body.replaceChildren(
      h(
        "div",
        { "data-automation-id": "progressBar" },
        h("div", { "data-automation-id": "progressBarActiveStep" }, step),
      ),
      h("div", { "data-automation-id": "applyFlowPage" }, h("h2", {}, step), ...pages[step]()),
      h("button", { "data-automation-id": "pageFooterNextButton" }, "Save and Continue"),
    );
  };
})();

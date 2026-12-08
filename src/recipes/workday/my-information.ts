import type { Profile } from "../../config/profile.js";
import type { Filler } from "../../fill/filler.js";
import { dropdown, radioGroup, textInput } from "./selectors.js";

const yesNo = (value: boolean | undefined) =>
  value === undefined ? undefined : value ? "Yes" : "No";

/** The "My Information" page: source, previous employment, name, address, phone. */
export async function fillMyInformation(fill: Filler, profile: Profile): Promise<void> {
  const page = fill.page;
  const { applicant, answers } = profile;

  await fill.choose(
    "How did you hear about us",
    dropdown(page, /how did you hear/i, { suffix: ["source"], automation: ["sourceDropdown"] }),
    answers.howDidYouHear,
  );
  await fill.radio(
    "Worked here before",
    radioGroup(page, /(previously|ever) (been )?(employed|worked)|former (employee|worker)/i, [
      "previousWorker",
    ]),
    yesNo(answers.previouslyWorkedHere),
  );

  await fill.text(
    "First name",
    textInput(page, /^\s*(legal )?first name/i, {
      suffix: ["firstName"],
      automation: ["legalNameSection_firstName"],
    }),
    applicant.firstName,
  );
  await fill.text(
    "Last name",
    textInput(page, /^\s*(legal )?(last name|family name|surname)/i, {
      suffix: ["lastName"],
      automation: ["legalNameSection_lastName"],
    }),
    applicant.lastName,
  );

  await fill.text(
    "Address line 1",
    textInput(page, /^\s*address line 1/i, {
      suffix: ["addressLine1"],
      automation: ["addressSection_addressLine1"],
    }),
    applicant.address.line1,
  );
  await fill.text(
    "City",
    textInput(page, /^\s*city/i, { suffix: ["city"], automation: ["addressSection_city"] }),
    applicant.address.city,
  );
  await fill.text(
    "Postal code",
    textInput(page, /^\s*(postal|zip) code/i, {
      suffix: ["postalCode"],
      automation: ["addressSection_postalCode"],
    }),
    applicant.address.postalCode,
  );

  await fill.text(
    "Email",
    textInput(page, /^\s*email/i, { suffix: ["emailAddress"], automation: ["email"] }),
    applicant.email,
  );
  await fill.choose(
    "Phone device type",
    dropdown(page, /phone device type/i, {
      suffix: ["phoneType"],
      automation: ["phone-device-type"],
    }),
    applicant.phone.deviceType,
  );
  await fill.text(
    "Phone number",
    textInput(page, /^\s*phone number/i, {
      suffix: ["phoneNumber"],
      automation: ["phone-number"],
    }),
    applicant.phone.number,
  );
}

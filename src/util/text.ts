import { stripVTControlCharacters } from "node:util";

/** Invisible characters that reorder the text around them. */
const DIRECTION_MARKS = /\p{Bidi_Control}/gu;
const CONTROL = /[\p{Cc}\u2028\u2029]+/gu;

/**
 * Makes text from a sheet or a website safe to print in a terminal: no escape
 * sequences, control characters or direction marks. Line breaks become spaces.
 */
export function cleanText(text: string): string {
  return stripVTControlCharacters(text).replace(DIRECTION_MARKS, "").replace(CONTROL, " ").trim();
}

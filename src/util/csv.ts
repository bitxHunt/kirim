/** Minimal CSV (RFC 4180): quoted fields, doubled quotes, line breaks inside quotes. */

const needsQuotes = /[",\r\n]|^\s|\s$/;

const quote = (cell: string) => (needsQuotes.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

export function formatCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(quote).join(",")}\n`).join("");
}

/** Spreadsheet apps run a cell that starts with one of these as a formula. */
const FORMULA = /^\s*[=+\-@]/;
const PROTECTED_FORMULA = /^'(?=\s*[=+\-@])/;

export const isFormula = (cell: string): boolean => FORMULA.test(cell);

/** Marks a formula-like cell as plain text with a leading `'`. */
export const protectCell = (cell: string): string => (isFormula(cell) ? `'${cell}` : cell);

/** Undoes `protectCell`. */
export const unprotectCell = (cell: string): string => cell.replace(PROTECTED_FORMULA, "");

/** Parses CSV text into rows. Blank lines are dropped. Throws on an unclosed quote. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, ""); // spreadsheet apps may add a byte order mark
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (quoted) throw new Error("a quoted value is never closed");
  endRow();
  return rows;
}

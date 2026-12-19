// Reading LinkedIn's Connections.csv (its "Get a copy of your data" export).
// Browser-safe: the file is read in the browser and sent in batches. The
// file starts with a few lines of notes before its header row; exports
// after 20 December 2026 leave Company and Position out (or empty).

/** Rows sent to the server at once. */
export const IMPORT_BATCH = 500;

export type ConnectionRow = {
  firstName: string;
  lastName: string;
  profileUrl: string;
  email: string;
  company: string;
  position: string;
  /** "2025-03-14", or "" when it doesn't say. */
  connectedOn: string;
};

/** The rows of a CSV text: quoted fields, escaped quotes, commas and line breaks inside quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** "14 Mar 2025" or "2025-03-14" as "2025-03-14"; "" when it isn't a date. */
export function connectedOnDate(value: string): string {
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(text);
  if (!match) return "";
  const month = MONTHS[match[2].toLowerCase()];
  return month ? `${match[3]}-${month}-${match[1].padStart(2, "0")}` : "";
}

export type ParsedConnections = { rows: ConnectionRow[]; hasCompanies: boolean } | { error: string };

/** The connections in a Connections.csv, or why it isn't one. */
export function parseConnectionsCsv(text: string): ParsedConnections {
  const rows = csvRows(text);
  const headerAt = rows.findIndex((row) => row.some((cell) => cell.trim().toLowerCase() === "first name") && row.some((cell) => cell.trim().toLowerCase() === "last name"));
  if (headerAt < 0) return { error: "That isn't LinkedIn's Connections.csv. It's in the ZIP from Settings & Privacy → Data privacy → Get a copy of your data." };
  const header = rows[headerAt].map((cell) => cell.trim().toLowerCase());
  const column = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const at = { first: column("first name"), last: column("last name"), url: column("url", "profile url"), email: column("email address", "email"), company: column("company"), position: column("position", "title"), on: column("connected on") };
  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
  const parsed = rows
    .slice(headerAt + 1)
    .map((row) => ({
      firstName: cell(row, at.first).slice(0, 200),
      lastName: cell(row, at.last).slice(0, 200),
      profileUrl: /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(cell(row, at.url)) ? cell(row, at.url).slice(0, 500) : "",
      email: cell(row, at.email).slice(0, 320),
      company: cell(row, at.company).slice(0, 300),
      position: cell(row, at.position).slice(0, 300),
      connectedOn: connectedOnDate(cell(row, at.on)),
    }))
    .filter((row) => row.firstName || row.lastName);
  return { rows: parsed, hasCompanies: parsed.some((row) => row.company) };
}

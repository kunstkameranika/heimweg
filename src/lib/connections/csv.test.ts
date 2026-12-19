import { describe, expect, it } from "vitest";

import { connectedOnDate, csvRows, parseConnectionsCsv } from "./csv";

const EXPORT = `\uFEFFNotes:
"When exporting your connection data, you may notice that some of the email addresses are missing."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Sebastian,Brehm,https://www.linkedin.com/in/sebastian-example,,Industrious,"Management, Germany",14 Mar 2019
Rami,Torrado,https://www.linkedin.com/in/rami-example,rami@example.com,One Hundred Berlin,"Head of ""Post""",02 Jan 2021
,,https://www.linkedin.com/in/nobody,,,,
Jane,Doe,not a link,,,,
`;

describe("parseConnectionsCsv", () => {
  it("reads LinkedIn's export after its notes, with quoted fields and dates", () => {
    const parsed = parseConnectionsCsv(EXPORT);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.hasCompanies).toBe(true);
    expect(parsed.rows).toEqual([
      { firstName: "Sebastian", lastName: "Brehm", profileUrl: "https://www.linkedin.com/in/sebastian-example", email: "", company: "Industrious", position: "Management, Germany", connectedOn: "2019-03-14" },
      { firstName: "Rami", lastName: "Torrado", profileUrl: "https://www.linkedin.com/in/rami-example", email: "rami@example.com", company: "One Hundred Berlin", position: 'Head of "Post"', connectedOn: "2021-01-02" },
      { firstName: "Jane", lastName: "Doe", profileUrl: "", email: "", company: "", position: "", connectedOn: "" },
    ]);
  });

  it("takes an export without companies, and refuses other files", () => {
    const parsed = parseConnectionsCsv("First Name,Last Name,URL,Connected On\r\nA,B,https://linkedin.com/in/ab,2026-12-21\r\n");
    expect(parsed).toEqual({ rows: [{ firstName: "A", lastName: "B", profileUrl: "https://linkedin.com/in/ab", email: "", company: "", position: "", connectedOn: "2026-12-21" }], hasCompanies: false });
    expect(parseConnectionsCsv("name,price\nx,1")).toEqual({ error: expect.stringContaining("isn't LinkedIn's Connections.csv") });
  });
});

describe("CSV helpers", () => {
  it("splits rows, keeping commas and line breaks inside quotes", () => {
    expect(csvRows('a,"b,c","d\ne"\nf')).toEqual([["a", "b,c", "d\ne"], ["f"]]);
  });

  it("reads LinkedIn's date formats", () => {
    expect(connectedOnDate("5 Sept 2024")).toBe("2024-09-05");
    expect(connectedOnDate("2024-09-05")).toBe("2024-09-05");
    expect(connectedOnDate("sometime")).toBe("");
    expect(connectedOnDate("5 Foo 2024")).toBe("");
  });
});

// Whether a connection works at a company: names compared loosely, since a
// profile says "Black Forest Labs GmbH" where a posting says "Black Forest
// Labs" and Brand watch says "BFL". Browser-safe.

const SUFFIXES = /\b(gmbh|ag|se|kg|ug|inc|incorporated|ltd|limited|llc|plc|bv|b\.v|sa|sas|sarl|srl|co|corp|corporation|company|group|holding|holdings|the)\b/g;

/** "Black Forest Labs GmbH" → "black forest labs"; "" for nothing usable. */
export function companyKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*?\)/g, " ")
    .replace(/[.,'’&+]/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Whether two company names are the same company: equal once tidied, or one
 * is the other plus words ("OpenAI" and "OpenAI Germany"). Names of under
 * three letters only match exactly.
 */
export function sameCompany(a: string, b: string): boolean {
  const x = companyKey(a);
  const y = companyKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length < 3) return false;
  return long.startsWith(`${short} `) || long === short.replace(/ /g, "") || long.replace(/ /g, "") === short.replace(/ /g, "");
}

/** LinkedIn's people search for a company, narrowed to the user's 2nd-degree network. */
export function secondDegreeSearchUrl(company: string): string {
  const url = new URL("https://www.linkedin.com/search/results/people/");
  url.searchParams.set("keywords", company.trim());
  url.searchParams.set("network", '["S"]');
  url.searchParams.set("origin", "FACETED_SEARCH");
  return url.toString();
}

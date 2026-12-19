import { describe, expect, it } from "vitest";

import { companyKey, sameCompany, secondDegreeSearchUrl } from "./match";

describe("company matching", () => {
  it("tidies legal forms, punctuation and accents", () => {
    expect(companyKey("Black Forest Labs GmbH")).toBe("black forest labs");
    expect(companyKey("Zalando SE (Berlin)")).toBe("zalando");
    expect(companyKey("Café & Co.")).toBe("cafe");
  });

  it("matches the same company written differently, and not others", () => {
    expect(sameCompany("Black Forest Labs GmbH", "Black Forest Labs")).toBe(true);
    expect(sameCompany("OpenAI Germany", "OpenAI")).toBe(true);
    expect(sameCompany("ElevenLabs", "Eleven Labs")).toBe(true);
    expect(sameCompany("n8n", "n8n GmbH")).toBe(true);
    expect(sameCompany("Open", "OpenAI")).toBe(false);
    expect(sameCompany("AI", "AI Labs")).toBe(false);
    expect(sameCompany("Spotify", "Shopify")).toBe(false);
    expect(sameCompany("", "Spotify")).toBe(false);
  });

  it("builds LinkedIn's 2nd-degree search for a company", () => {
    const url = new URL(secondDegreeSearchUrl(" Black Forest Labs "));
    expect(url.origin + url.pathname).toBe("https://www.linkedin.com/search/results/people/");
    expect(url.searchParams.get("keywords")).toBe("Black Forest Labs");
    expect(url.searchParams.get("network")).toBe('["S"]');
  });
});

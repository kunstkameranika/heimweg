import { describe, expect, it } from "vitest";

import type { Extracted } from "@/lib/application-data";
import { demoProfile } from "@/lib/demo-profile";

import { MockProvider } from "../providers/mock";

import { withinLimit, writeOutreach, type OutreachInput } from "./write-outreach";
import type { TaskOptions } from "./prompt-parts";

const options: TaskOptions = { creativity: "BALANCED", strict: true, language: null };
const extracted: Extracted = {
  title: "Senior Account Executive · Black Forest Labs",
  company: "Black Forest Labs",
  role: "Senior Account Executive",
  location: "Freiburg",
  mode: "Remote-first",
  salary: "",
  deadline: null,
  requirements: [{ text: "Closed technical B2B deals", kind: "skill", skill: "Sales", years: null, language: null }],
  asksForReferences: false,
  language: "English",
};
const input = (change: Partial<OutreachInput> = {}): OutreachInput => ({
  profile: demoProfile(),
  job: { extracted, match: null, applied: true },
  contact: { name: "Sarah Senobari", title: "Chief of Staff", company: "Black Forest Labs", relation: "" },
  channel: "LINKEDIN_NOTE",
  facts: ["We fine-tune our retouching model on FLUX."],
  ...change,
});
const prompt = (provider: MockProvider) => [provider.calls[0].system, ...provider.calls[0].messages.map((message) => message.content)].join("\n");

describe("writeOutreach", () => {
  it("drafts a connection note in the candidate's voice, about the job and the person", async () => {
    const provider = new MockProvider({ reply: () => ({ subject: "ignored", body: " Hi Sarah, we fine-tune on FLUX \u2014 so I know it well.\n\n\n\nNika " }) });
    const { data, promptVersion } = await writeOutreach(provider, input(), options);
    expect(promptVersion).toBe("write-outreach@1");
    expect(data).toEqual({ subject: "", body: "Hi Sarah, we fine-tune on FLUX, so I know it well.\n\nNika" });
    const text = prompt(provider);
    expect(text).toContain("at most 270 characters");
    expect(text).toContain("first contact");
    expect(text).toContain("the candidate has applied already");
    expect(text).toContain("We fine-tune our retouching model on FLUX.");
    expect(text).toContain("I hope this message finds you well");
  });

  it("asks again shorter when a connection note is too long, then cuts it at a sentence", async () => {
    const long = `${"This sentence is long enough. ".repeat(12)}End`;
    let calls = 0;
    const provider = new MockProvider({ reply: () => ({ subject: null, body: calls++ === 0 ? long : long }) });
    const { data } = await writeOutreach(provider, input(), options);
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1].messages[0].content).toContain("over LinkedIn's limit");
    expect(data.body.length).toBeLessThanOrEqual(300);
    expect(data.body.endsWith(".")).toBe(true);
  });

  it("writes an email with a subject, using how they know the person, without a job", async () => {
    const provider = new MockProvider({ reply: () => ({ subject: " Coffee  in\nBerlin? ", body: "Hi Sebastian,\n\nThanks for thinking of me.\n\nBest,\nNika Apriashvili" }) });
    const { data } = await writeOutreach(provider, input({ channel: "EMAIL", job: null, contact: { name: "Sebastian", title: "", company: "Industrious", relation: "former colleague at Factory" } }), options);
    expect(data.subject).toBe("Coffee in Berlin?");
    expect(prompt(provider)).toContain("former colleague at Factory");
    expect(prompt(provider)).not.toContain("The job it's about");
  });
});

describe("writeOutreach intro requests", () => {
  it("writes to the mutual connection about the person, with something to forward", async () => {
    const provider = new MockProvider({ reply: () => ({ subject: null, body: "Hi Sebastian, could you introduce me to Patrick?\n\nSomething you could forward: ...\n\nNika" }) });
    const { data } = await writeOutreach(provider, input({ channel: "INTRO_REQUEST", contact: { name: "Patrick Brown", title: "Chief of Staff", company: "Industrious", relation: "", via: "Sebastian Brehm" } }), options);
    expect(data.subject).toBe("");
    expect(data.body).toContain("introduce me to Patrick");
    const text = prompt(provider);
    expect(text).toContain("Who could introduce them: Sebastian Brehm");
    expect(text).toContain("Something you could forward:");
    expect(text).toContain("not to the person themselves");
  });
});

describe("withinLimit", () => {
  it("keeps short text, and cuts long text at a sentence or else a word", () => {
    expect(withinLimit("Short.", 10)).toBe("Short.");
    expect(withinLimit("One two three. Four five six seven", 20)).toBe("One two three.");
    expect(withinLimit("Onetwothree fourfivesix seveneight", 20)).toBe("Onetwothree");
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockProvider } from "@/lib/ai/providers/mock";
import { createTestClient, resetDatabase } from "@/test/db";

import { addContact, deleteContact, deleteMessage, dueFollowUps, editMessage, getContact, listContacts, markReplied, markSent, saveDraft, setFollowUp, updateContact } from "./store";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const provider = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => provider.current }));
vi.mock("@/lib/ai/task-options", () => ({ loadTaskOptions: async () => ({ creativity: "BALANCED", strict: true, language: null }) }));
vi.mock("@/lib/profile-data", async () => {
  const { demoProfile } = await import("@/lib/demo-profile");
  return { loadProfile: async () => demoProfile(), loadFactTexts: async () => ["Fine-tunes on FLUX."] };
});
vi.mock("@/lib/jobs/runner", () => ({ defineJob: <T,>(definition: T) => definition }));

const prisma = () => db.client!;
const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-18T10:00:00Z");

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().application.create({ data: { id: "app-1", title: "Senior Account Executive", company: "Black Forest Labs", status: "SENT", postingText: "We're hiring." } });
});
afterAll(() => prisma().$disconnect());

describe("contacts", () => {
  it("adds a person to an application, taking its company and tidying the LinkedIn link", async () => {
    const added = await addContact({ name: " Sarah Senobari ", title: "Chief of Staff", linkedinUrl: "linkedin.com/in/sarah?utm=x#top" }, "app-1");
    expect(added).toMatchObject({ name: "Sarah Senobari", company: "Black Forest Labs", linkedinUrl: "https://linkedin.com/in/sarah", applicationId: "app-1", messages: [] });
    expect(await listContacts("app-1")).toHaveLength(1);
    expect(await listContacts()).toHaveLength(1);
    const updated = await updateContact(added.id, { name: "Sarah", email: "sarah@example.com", relation: "met at a conference" });
    expect(updated).toMatchObject({ name: "Sarah", email: "sarah@example.com", relation: "met at a conference", linkedinUrl: "" });
  });

  it("refuses links that aren't LinkedIn, bad emails, and gone records", async () => {
    await expect(addContact({ name: "X", linkedinUrl: "https://evil.example/in/x" }, null)).rejects.toThrow("isn't a LinkedIn link");
    await expect(addContact({ name: "X", linkedinUrl: "javascript:alert(1)" }, null)).rejects.toThrow("isn't a LinkedIn link");
    await expect(addContact({ name: "X", email: "nope" }, null)).rejects.toThrow("isn't an email address");
    await expect(addContact({ name: "X" }, "gone")).rejects.toThrow("no longer there");
    await expect(updateContact("gone", { name: "X" })).rejects.toThrow("no longer on the list");
    await expect(getContact("gone")).rejects.toThrow("no longer on the list");
    await expect(addContact({ name: " " }, null)).rejects.toThrow();
  });

  it("keeps a person when their application is deleted, and drops their notes with them", async () => {
    const contact = await addContact({ name: "Sarah" }, "app-1");
    await saveDraft(contact.id, { channel: "LINKEDIN_NOTE", body: "Hi" });
    await prisma().application.delete({ where: { id: "app-1" } });
    expect((await getContact(contact.id)).applicationId).toBeNull();
    await deleteContact(contact.id);
    expect(await prisma().outreachMessage.count()).toBe(0);
  });
});

describe("notes", () => {
  it("moves a note from draft to sent to replied, with a follow-up in between", async () => {
    const contact = await addContact({ name: "Sarah" }, "app-1");
    const draft = await saveDraft(contact.id, { channel: "EMAIL", subject: " Hello ", body: " Hi Sarah " , writtenWith: "write-outreach@1" });
    expect(draft).toMatchObject({ status: "DRAFT", subject: "Hello", body: "Hi Sarah", drafted: true, sentAt: null });
    expect(await editMessage(draft.id, { subject: "Hi", body: "Hi Sarah, again" })).toMatchObject({ subject: "Hi", body: "Hi Sarah, again" });

    const sent = await markSent(draft.id, now);
    expect(sent).toMatchObject({ status: "SENT", sentAt: now.toISOString(), followUpAt: new Date(now.getTime() + 7 * DAY).toISOString() });
    await expect(editMessage(draft.id, { body: "changed" })).rejects.toThrow("stays as it went");
    expect(await dueFollowUps(new Date(now.getTime() + 6 * DAY))).toEqual([]);
    const [due] = await dueFollowUps(new Date(now.getTime() + 8 * DAY));
    expect(due).toMatchObject({ contact: { name: "Sarah" }, message: { id: draft.id }, applicationTitle: "Senior Account Executive at Black Forest Labs" });

    expect((await setFollowUp(draft.id, 3, now)).followUpAt).toBe(new Date(now.getTime() + 3 * DAY).toISOString());
    expect((await setFollowUp(draft.id, null, now)).followUpAt).toBeNull();
    const replied = await markReplied(draft.id, new Date(now.getTime() + DAY));
    expect(replied).toMatchObject({ status: "REPLIED", sentAt: now.toISOString(), followUpAt: null });
    await expect(setFollowUp(draft.id, 7, now)).rejects.toThrow("Only a sent note");
  });

  it("keeps only an email's subject, and refuses empty or gone notes", async () => {
    const contact = await addContact({ name: "Sarah" }, null);
    expect((await saveDraft(contact.id, { channel: "LINKEDIN_NOTE", subject: "dropped", body: "Hi" })).subject).toBe("");
    const empty = await saveDraft(contact.id, { channel: "LINKEDIN_MESSAGE", body: "  " });
    await expect(markSent(empty.id, now)).rejects.toThrow("empty");
    await expect(saveDraft("gone", { channel: "EMAIL", body: "Hi" })).rejects.toThrow("no longer on the list");
    await deleteMessage(empty.id);
    for (const work of [() => editMessage(empty.id, { body: "x" }), () => markSent(empty.id), () => markReplied(empty.id), () => setFollowUp(empty.id, 1)]) {
      await expect(work()).rejects.toThrow("no longer there");
    }
  });
});

describe("writeOutreachJob", () => {
  it("drafts a note about the contact's application and keeps it as a draft", async () => {
    const contact = await addContact({ name: "Sarah Senobari", title: "Chief of Staff" }, "app-1");
    const mock = new MockProvider({ reply: () => ({ subject: null, body: "Hi Sarah, I applied for the AE role.\n\nNika" }) });
    provider.current = mock;
    const { writeOutreachJob } = await import("@/lib/jobs/write-outreach");
    const { messageId } = await writeOutreachJob.run({ contactId: contact.id, channel: "LINKEDIN_NOTE", hint: "mention FLUX" }, { id: "job", step: async () => {}, signal: new AbortController().signal });
    const saved = await prisma().outreachMessage.findUniqueOrThrow({ where: { id: messageId } });
    expect(saved).toMatchObject({ status: "DRAFT", channel: "LINKEDIN_NOTE", body: "Hi Sarah, I applied for the AE role.\n\nNika", writtenWith: "write-outreach@1" });
    const sent = mock.calls[0].messages[0].content;
    expect(sent).toContain("Senior Account Executive");
    expect(sent).toContain("the candidate has applied already");
    expect(sent).toContain("- Fine-tunes on FLUX.");
    expect(sent).toContain("- mention FLUX");
  });
});

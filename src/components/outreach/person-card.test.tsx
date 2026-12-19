import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";
import type { ContactView, OutreachMessageView } from "@/lib/outreach/types";

import { addPerson, addTypedNote, editNote, followUpLater, loadPerson, markNoteReplied, markNoteSent, removeNote, removePerson, startWritingNote } from "@/app/(app)/people/actions";

import { PersonCard } from "./person-card";
import { PersonForm } from "./person-form";

vi.mock("@/app/(app)/people/actions", () => ({
  addPerson: vi.fn(), updatePerson: vi.fn(), removePerson: vi.fn(), startWritingNote: vi.fn(), addTypedNote: vi.fn(), editNote: vi.fn(),
  markNoteSent: vi.fn(), markNoteReplied: vi.fn(), followUpLater: vi.fn(), removeNote: vi.fn(), loadPerson: vi.fn(),
}));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: { ok: boolean; error?: string }) => result }));
const job = vi.hoisted(() => ({ onChange: undefined as ((job: { status: string; error?: string | null }) => void) | undefined }));
vi.mock("@/hooks/use-job", () => ({
  useJob: (id: string | null, _revision: number, onChange: (job: { status: string }) => void) => {
    job.onChange = id ? onChange : undefined;
    return id ? { status: "RUNNING", step: "Writing the note" } : null;
  },
}));
vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn(async () => true) }));

const message = (change: Partial<OutreachMessageView> = {}): OutreachMessageView => ({
  id: "m1", channel: "LINKEDIN_NOTE", subject: "", body: "Hi Sarah, I applied for the AE role.", status: "DRAFT",
  sentAt: null, repliedAt: null, followUpAt: null, drafted: true, createdAt: "2026-12-18T10:00:00Z", ...change,
});
const sarah = (messages: OutreachMessageView[] = []): ContactView => ({
  id: "c1", name: "Sarah Senobari", title: "Chief of Staff", company: "Black Forest Labs", linkedinUrl: "https://www.linkedin.com/in/sarah",
  email: "", relation: "", via: "", applicationId: "app-1", messages,
});

beforeEach(() => vi.clearAllMocks());

describe("PersonCard", () => {
  it("drafts a note in the background and shows it when it's ready", async () => {
    const user = userEvent.setup();
    render(<PersonCard initial={sarah()} aiReady />);
    expect(screen.getByRole("link", { name: "LinkedIn profile ↗" })).toHaveAttribute("href", "https://www.linkedin.com/in/sarah");
    vi.mocked(startWritingNote).mockResolvedValueOnce({ ok: true, data: "job-1" });
    await user.type(screen.getByLabelText("Anything to mention? (optional)"), "FLUX");
    await user.click(screen.getByRole("button", { name: "Write a note" }));
    expect(startWritingNote).toHaveBeenCalledWith({ contactId: "c1", channel: "LINKEDIN_NOTE", hint: "FLUX" });
    expect(await screen.findByRole("button", { name: "Writing the note" })).toBeDisabled();
    vi.mocked(loadPerson).mockResolvedValueOnce({ ok: true, data: sarah([message()]) });
    job.onChange?.({ status: "DONE" });
    expect(await screen.findByDisplayValue("Hi Sarah, I applied for the AE role.")).toBeInTheDocument();
    expect(screen.getByText("36 of 300 characters")).toBeInTheDocument();
  });

  it("asks for an AI provider first, and can be typed by hand instead", async () => {
    const user = userEvent.setup();
    render(<PersonCard initial={sarah()} aiReady={false} />);
    await user.click(screen.getByRole("button", { name: "Write a note" }));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("needs an AI provider"));
    await user.click(screen.getByRole("button", { name: "Write it myself" }));
    await user.type(screen.getByLabelText("Note"), "x".repeat(301));
    expect(screen.getByText(/LinkedIn won't take it this long/)).toBeInTheDocument();
    vi.mocked(addTypedNote).mockResolvedValueOnce({ ok: true, data: sarah([message({ drafted: false })]) });
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(addTypedNote).toHaveBeenCalledWith({ contactId: "c1", channel: "LINKEDIN_NOTE", subject: "", body: "x".repeat(301) });
  });

  it("saves edits, then marks the note sent, replied, and handles follow-ups", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PersonCard initial={sarah([message()])} aiReady />);
    await user.type(screen.getByLabelText("Note"), " Thanks!");
    expect(screen.getByRole("button", { name: "I sent it" })).toBeDisabled();
    vi.mocked(editNote).mockResolvedValueOnce({ ok: true, data: sarah([message({ body: "Hi Sarah, I applied for the AE role. Thanks!" })]) });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(editNote).toHaveBeenCalledWith({ id: "m1", subject: "", body: "Hi Sarah, I applied for the AE role. Thanks!" });
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(toast).toHaveBeenCalledWith("Copied. Paste it into LinkedIn or your email.");

    vi.mocked(markNoteSent).mockResolvedValueOnce({ ok: true, data: sarah([message({ status: "SENT", sentAt: "2026-12-01T10:00:00Z", followUpAt: "2026-12-08T10:00:00Z" })]) });
    await user.click(screen.getByRole("button", { name: "I sent it" }));
    expect(await screen.findByText("Follow-up due")).toBeInTheDocument();
    vi.mocked(followUpLater).mockResolvedValueOnce({ ok: true, data: sarah([message({ status: "SENT", sentAt: "2026-12-01T10:00:00Z", followUpAt: null })]) });
    await user.click(screen.getByRole("button", { name: "No follow-up" }));
    expect(followUpLater).toHaveBeenCalledWith({ id: "m1", days: null });
    expect(await screen.findByText(/no follow-up/)).toBeInTheDocument();
    vi.mocked(markNoteReplied).mockResolvedValueOnce({ ok: true, data: sarah([message({ status: "REPLIED", sentAt: "2026-12-01T10:00:00Z", repliedAt: "2026-12-02T10:00:00Z" })]) });
    await user.click(screen.getByRole("button", { name: "They replied" }));
    expect(await screen.findByText(/replied 2 Dec/)).toBeInTheDocument();

    vi.mocked(removeNote).mockResolvedValueOnce({ ok: true, data: sarah() });
    await user.click(screen.getByRole("button", { name: "Delete note to Sarah Senobari" }));
    expect(removeNote).toHaveBeenCalledWith({ id: "m1" });
    rerender(<PersonCard initial={sarah()} aiReady />);
  });

  it("removes the person", async () => {
    const user = userEvent.setup();
    const removed = vi.fn();
    render(<PersonCard initial={sarah()} aiReady onRemoved={removed} />);
    vi.mocked(removePerson).mockResolvedValueOnce({ ok: true, data: undefined });
    await user.click(screen.getByRole("button", { name: "Remove Sarah Senobari" }));
    expect(removed).toHaveBeenCalledWith("c1");
  });
});

describe("PersonForm", () => {
  it("adds a person to an application and shows why one can't be saved", async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<PersonForm applicationId="app-1" initial={{ company: "Black Forest Labs" }} onSaved={saved} />);
    expect(screen.getByRole("button", { name: "Add person" })).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Sarah");
    await user.type(screen.getByLabelText("LinkedIn profile link"), "nope");
    vi.mocked(addPerson).mockResolvedValueOnce({ ok: false, error: "That isn't a LinkedIn link." });
    await user.click(screen.getByRole("button", { name: "Add person" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That isn't a LinkedIn link.");
    expect(addPerson).toHaveBeenCalledWith({ applicationId: "app-1", contact: expect.objectContaining({ name: "Sarah", company: "Black Forest Labs", linkedinUrl: "nope" }) });
    vi.mocked(addPerson).mockResolvedValueOnce({ ok: true, data: sarah() });
    await user.click(screen.getByRole("button", { name: "Add person" }));
    expect(saved).toHaveBeenCalledWith(sarah());
  });
});

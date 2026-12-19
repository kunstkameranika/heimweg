"use client";

import { useState, useTransition } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { OutreachChannel } from "@/generated/prisma/enums";
import { useJob } from "@/hooks/use-job";
import { copyText } from "@/lib/copy-text";
import { CHANNELS, channelLabel, followUpDue, LINKEDIN_NOTE_LIMIT, type ContactView, type OutreachMessageView } from "@/lib/outreach/types";

import {
  addTypedNote,
  editNote,
  followUpLater,
  loadPerson,
  markNoteReplied,
  markNoteSent,
  removeNote,
  removePerson,
  startWritingNote,
} from "@/app/(app)/people/actions";

import { PersonForm } from "./person-form";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * One person to reach out to: who they are, "Write a note" (drafted by the
 * AI in the background, or typed), and every note with whether it was sent
 * and answered. Dossier never sends anything: Copy, then send it on
 * LinkedIn or by email, then mark it sent.
 */
export function PersonCard({ initial, aiReady, context, onRemoved }: { initial: ContactView; aiReady: boolean; context?: React.ReactNode; onRemoved?: (id: string) => void }) {
  const [contact, setContact] = useState(initial);
  const [received, setReceived] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [channel, setChannel] = useState<OutreachChannel>(initial.via ? "INTRO_REQUEST" : initial.linkedinUrl || !initial.email ? "LINKEDIN_NOTE" : "EMAIL");
  const [hint, setHint] = useState("");
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState({ subject: "", body: "" });
  const [jobId, setJobId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // A fresh server snapshot replaces local state.
  if (received !== initial) {
    setReceived(initial);
    setContact(initial);
  }

  const job = useJob(jobId, 0, (update) => {
    if (update.status === "FAILED") {
      setJobId(null);
      toast(update.error ?? "The note couldn't be written. Try again.");
    } else if (update.status === "DONE") {
      setJobId(null);
      void loadPerson({ id: contact.id }).then((result) => result.ok && setContact(result.data));
    }
  });

  const run = (work: () => Promise<{ ok: true; data: ContactView } | { ok: false; error: string }>) =>
    startTransition(async () => {
      const result = toastResult(await work());
      if (result.ok) setContact(result.data);
    });

  const write = () => {
    if (!aiReady) return toast("Drafting a note needs an AI provider. Choose one in Settings → AI provider, or write it yourself.");
    startTransition(async () => {
      const result = await startWritingNote({ contactId: contact.id, channel, hint });
      if (result.ok) {
        setJobId(result.data);
        setHint("");
      } else toast(result.error);
    });
  };

  const saveTyped = () =>
    run(async () => {
      const result = await addTypedNote({ contactId: contact.id, channel, ...typed });
      if (result.ok) {
        setTyping(false);
        setTyped({ subject: "", body: "" });
      }
      return result;
    });

  const remove = () =>
    startTransition(async () => {
      const result = toastResult(await removePerson({ id: contact.id }));
      if (result.ok) onRemoved?.(contact.id);
    });

  const writing = jobId !== null;

  return (
    <Card padding="none" className="flex flex-col gap-4 px-6 py-5">
      {editing ? (
        <PersonForm
          initial={contact}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setContact(saved);
            setEditing(false);
          }}
          personId={contact.id}
        />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="text-field font-medium [overflow-wrap:anywhere]">{contact.name}</h3>
            {(contact.title || contact.company) && <p className="text-meta text-muted">{[contact.title, contact.company].filter(Boolean).join(" · ")}</p>}
            {contact.relation && <p className="text-meta text-muted">How you know them: {contact.relation}</p>}
            {contact.via && <p className="text-meta text-muted">Mutual connection: {contact.via}</p>}
            {context}
            <p className="flex flex-wrap gap-x-4 text-meta">
              {contact.linkedinUrl && (
                <a href={contact.linkedinUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  LinkedIn profile ↗
                </a>
              )}
              {contact.email && (
                <a href={`mailto:${contact.email}`} className="underline underline-offset-2">
                  {contact.email}
                </a>
              )}
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="text" size="sm" disabled={pending} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="danger-text" size="sm" aria-label={`Remove ${contact.name}`} disabled={pending} onClick={remove}>
              Remove
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
          <Select label="Note for" hint={CHANNELS.find((entry) => entry.value === channel)?.hint} value={channel} onChange={(event) => setChannel(event.target.value as OutreachChannel)}>
            {CHANNELS.filter((entry) => entry.value !== "INTRO_REQUEST" || contact.via || channel === "INTRO_REQUEST").map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </Select>
          <Input label="Anything to mention? (optional)" placeholder="e.g. we met at a Factory event" value={hint} maxLength={500} onChange={(event) => setHint(event.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={write} disabled={writing || pending}>
            {writing ? (job?.step ?? "Writing the note…") : "Write a note"}
          </Button>
          <Button variant="text" size="sm" disabled={writing || pending} onClick={() => setTyping((open) => !open)}>
            {typing ? "Cancel" : "Write it myself"}
          </Button>
        </div>
        {typing && (
          <div className="flex flex-col gap-3">
            {channel === "EMAIL" && <Input label="Subject" value={typed.subject} maxLength={300} onChange={(event) => setTyped({ ...typed, subject: event.target.value })} />}
            <Textarea label="Note" rows={5} value={typed.body} onChange={(event) => setTyped({ ...typed, body: event.target.value })} />
            {channel === "LINKEDIN_NOTE" && <Counter text={typed.body} />}
            <div>
              <Button variant="secondary" size="sm" disabled={pending || !typed.body.trim()} onClick={saveTyped}>
                Save note
              </Button>
            </div>
          </div>
        )}
      </div>

      {contact.messages.length > 0 && (
        <ol className="flex flex-col gap-4 border-t border-line pt-4">
          {contact.messages.map((message) => (
            <li key={message.id}>
              <Note message={message} contact={contact} pending={pending} run={run} />
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Counter({ text }: { text: string }) {
  const over = text.trim().length > LINKEDIN_NOTE_LIMIT;
  return (
    <p className={over ? "text-meta text-error" : "text-meta text-muted"}>
      {text.trim().length} of {LINKEDIN_NOTE_LIMIT} characters{over ? ": LinkedIn won't take it this long" : ""}
    </p>
  );
}

function Note({
  message,
  contact,
  pending,
  run,
}: {
  message: OutreachMessageView;
  contact: ContactView;
  pending: boolean;
  run: (work: () => Promise<{ ok: true; data: ContactView } | { ok: false; error: string }>) => void;
}) {
  const [subject, setSubject] = useState(message.subject);
  const [body, setBody] = useState(message.body);
  const draft = message.status === "DRAFT";
  const due = followUpDue(message, new Date());
  const changed = body !== message.body || subject !== message.subject;

  const copy = async () => {
    const text = message.channel === "EMAIL" && subject ? `${subject}\n\n${body}` : body;
    toast((await copyText(text)) ? "Copied. Paste it into LinkedIn or your email." : "Couldn't copy. Select the text and copy it instead.");
  };
  const sendLink =
    message.channel === "INTRO_REQUEST"
      ? ""
      : message.channel === "EMAIL"
      ? contact.email && `mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
      : contact.linkedinUrl;

  const status = draft
    ? `Draft${message.drafted ? ", written by the AI" : ""}`
    : message.status === "REPLIED"
      ? `Sent ${message.sentAt ? day(message.sentAt) : ""} · replied ${message.repliedAt ? day(message.repliedAt) : ""}`
      : `Sent ${message.sentAt ? day(message.sentAt) : ""}${message.followUpAt ? ` · follow up ${due ? "now" : day(message.followUpAt)}` : " · no follow-up"}`;

  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap gap-x-2 text-meta text-muted" suppressHydrationWarning>
        <span className="font-medium text-ink">{channelLabel(message.channel)}</span>
        <span>{status}</span>
        {due && <span className="font-medium text-warning">Follow-up due</span>}
      </p>
      {draft ? (
        <>
          {message.channel === "EMAIL" && <Input label="Subject" value={subject} maxLength={300} onChange={(event) => setSubject(event.target.value)} />}
          <Textarea label="Note" rows={message.channel === "LINKEDIN_NOTE" ? 4 : 8} value={body} onChange={(event) => setBody(event.target.value)} />
          {message.channel === "LINKEDIN_NOTE" && <Counter text={body} />}
        </>
      ) : (
        <div className="whitespace-pre-wrap rounded-card bg-canvas px-4 py-3 text-sm">
          {message.subject && <p className="mb-2 font-medium">{message.subject}</p>}
          {message.body}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {draft && changed && (
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => editNote({ id: message.id, subject, body }))}>
            Save changes
          </Button>
        )}
        <Button variant="text" size="sm" onClick={() => void copy()}>
          Copy
        </Button>
        {sendLink && (
          <a href={sendLink} target="_blank" rel="noreferrer" className="text-sm text-muted underline underline-offset-2 hover:text-ink">
            {message.channel === "EMAIL" ? "Open in your email" : "Open their LinkedIn"}
          </a>
        )}
        {draft && (
          <Button size="sm" disabled={pending || changed} onClick={() => run(() => markNoteSent({ id: message.id }))}>
            I sent it
          </Button>
        )}
        {message.status === "SENT" && (
          <>
            <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => markNoteReplied({ id: message.id }))}>
              They replied
            </Button>
            <Button variant="text" size="sm" disabled={pending} onClick={() => run(() => followUpLater({ id: message.id, days: 7 }))}>
              Remind me in a week
            </Button>
            {message.followUpAt && (
              <Button variant="text" size="sm" disabled={pending} onClick={() => run(() => followUpLater({ id: message.id, days: null }))}>
                No follow-up
              </Button>
            )}
          </>
        )}
        <Button variant="danger-text" size="sm" aria-label={`Delete note to ${contact.name}`} disabled={pending} onClick={() => run(() => removeNote({ id: message.id }))}>
          Delete
        </Button>
      </div>
    </div>
  );
}

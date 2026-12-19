"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { OutreachChannel } from "@/generated/prisma/enums";
import { action, ActionError } from "@/lib/action";
import { isAiConfigured } from "@/lib/ai/config";
import { clearConnections, connectionRowSchema, connectionStats, getConnection, IMPORT_BATCH, importConnections } from "@/lib/connections/store";
import { findUnfinishedJobs, startJob } from "@/lib/jobs/runner";
import { outreachJobKey, writeOutreachJob } from "@/lib/jobs/write-outreach";
import {
  addContact,
  contactInputSchema,
  deleteContact,
  deleteMessage,
  editMessage,
  getContact,
  markReplied,
  markSent,
  saveDraft,
  setFollowUp,
  updateContact,
} from "@/lib/outreach/store";
import { prisma } from "@/lib/prisma";

// Outreach (People on an application, and the People screen): the user's
// contacts and the notes Dossier drafts for them. Dossier never sends them.

const id = z.string().min(1).max(100);

function refresh() {
  revalidatePath("/people");
  revalidatePath("/applications/[id]", "page");
}

/** The contact a note belongs to, for answering with the whole contact. */
async function contactOf(messageId: string): Promise<string> {
  const message = await prisma.outreachMessage.findUnique({ where: { id: messageId }, select: { contactId: true } });
  if (!message) throw new ActionError("That note is no longer there.");
  return message.contactId;
}

export const addPerson = action(z.object({ applicationId: id.nullable(), contact: contactInputSchema }), async ({ applicationId, contact }) => {
  const added = await addContact(contact, applicationId);
  refresh();
  return added;
});

export const updatePerson = action(z.object({ id, contact: contactInputSchema }), async ({ id, contact }) => {
  const updated = await updateContact(id, contact);
  refresh();
  return updated;
});

export const removePerson = action(z.object({ id }), async ({ id }) => {
  await deleteContact(id);
  refresh();
});

/** "Write a note": drafted in the background; returns the job's id. */
export const startWritingNote = action(z.object({ contactId: id, channel: z.enum(OutreachChannel), hint: z.string().max(500).default("") }), async ({ contactId, channel, hint }) => {
  await getContact(contactId);
  if (!(await isAiConfigured())) throw new ActionError("That needs an AI provider. Choose one in Settings → AI provider.");
  const [running] = await findUnfinishedJobs(outreachJobKey(contactId));
  return running?.id ?? startJob(writeOutreachJob, { contactId, channel, hint }, { key: outreachJobKey(contactId) });
});

/** A note the user writes themselves. */
export const addTypedNote = action(
  z.object({ contactId: id, channel: z.enum(OutreachChannel), subject: z.string().max(300).default(""), body: z.string().trim().min(1, "Write the note first.").max(5000) }),
  async ({ contactId, channel, subject, body }) => {
    await saveDraft(contactId, { channel, subject, body });
    refresh();
    return getContact(contactId);
  },
);

export const editNote = action(z.object({ id, subject: z.string().max(300).optional(), body: z.string().max(5000) }), async ({ id, subject, body }) => {
  await editMessage(id, { subject, body });
  return getContact(await contactOf(id));
});

export const markNoteSent = action(z.object({ id }), async ({ id }) => {
  await markSent(id);
  refresh();
  return getContact(await contactOf(id));
});

export const markNoteReplied = action(z.object({ id }), async ({ id }) => {
  await markReplied(id);
  refresh();
  return getContact(await contactOf(id));
});

/** "Remind me in a week" (days), or "No follow-up" (null). */
export const followUpLater = action(z.object({ id, days: z.number().int().min(1).max(60).nullable() }), async ({ id, days }) => {
  await setFollowUp(id, days);
  refresh();
  return getContact(await contactOf(id));
});

export const removeNote = action(z.object({ id }), async ({ id }) => {
  const contactId = await contactOf(id);
  await deleteMessage(id);
  refresh();
  return getContact(contactId);
});

/** The contact as it is now, e.g. once a drafted note is saved. */
export const loadPerson = action(z.object({ id }), async ({ id }) => getContact(id));

// ─── LinkedIn connections ────────────────────────────────────────────────────

/** One batch of rows read from Connections.csv in the browser. */
export const importConnectionBatch = action(z.object({ rows: z.array(connectionRowSchema).max(IMPORT_BATCH) }), async ({ rows }) => {
  const result = await importConnections(rows);
  refresh();
  return { ...result, stats: await connectionStats() };
});

export const deleteImportedConnections = action(z.object({}), async () => {
  const count = await clearConnections();
  refresh();
  return count;
});

/** "Add to People" on a connection who works at the application's company. */
export const addConnectionAsPerson = action(z.object({ applicationId: id, connectionId: id }), async ({ applicationId, connectionId }) => {
  const connection = await getConnection(connectionId);
  if (!connection) throw new ActionError("That connection is no longer imported.");
  const added = await addContact(
    { name: connection.name, title: connection.position, company: connection.company, linkedinUrl: connection.profileUrl, relation: "LinkedIn connection" },
    applicationId,
  );
  refresh();
  return added;
});

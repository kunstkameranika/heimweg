import "server-only";

import { z } from "zod";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { OutreachChannel } from "@/generated/prisma/enums";
import { ActionError } from "@/lib/action";
import { isEmailAddress } from "@/lib/application-email";
import { prisma } from "@/lib/prisma";

import { FOLLOW_UP_DAYS, linkedinProfileUrl, type ContactView, type OutreachMessageView } from "./types";

// Storing outreach: contacts, the notes drafted or typed for them, and
// whether each was sent and answered.

const DAY_MS = 24 * 60 * 60 * 1000;
const GONE = "That person is no longer on the list.";
const MESSAGE_GONE = "That note is no longer there.";

export const contactInputSchema = z.object({
  name: z.string().trim().min(1, "Add their name.").max(200),
  title: z.string().trim().max(200).default(""),
  company: z.string().trim().max(200).default(""),
  linkedinUrl: z.string().trim().max(500).default(""),
  email: z.string().trim().max(320).default(""),
  relation: z.string().trim().max(500).default(""),
  via: z.string().trim().max(200).default(""),
});
export type ContactInput = z.input<typeof contactInputSchema>;

const withMessages = { messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] } } satisfies Prisma.ContactInclude;
type ContactRow = Prisma.ContactGetPayload<{ include: typeof withMessages }>;

const iso = (date: Date | null) => date?.toISOString() ?? null;

export function messageView(row: ContactRow["messages"][number]): OutreachMessageView {
  return {
    id: row.id,
    channel: row.channel,
    subject: row.subject,
    body: row.body,
    status: row.status,
    sentAt: iso(row.sentAt),
    repliedAt: iso(row.repliedAt),
    followUpAt: iso(row.followUpAt),
    drafted: row.writtenWith !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

const contactView = (row: ContactRow): ContactView => ({
  id: row.id,
  name: row.name,
  title: row.title,
  company: row.company,
  linkedinUrl: row.linkedinUrl,
  email: row.email,
  relation: row.relation,
  via: row.via,
  applicationId: row.applicationId,
  messages: row.messages.map(messageView),
});

function cleaned(input: ContactInput) {
  const data = contactInputSchema.parse(input);
  const linkedinUrl = linkedinProfileUrl(data.linkedinUrl);
  if (data.linkedinUrl && !linkedinUrl) throw new ActionError("That isn't a LinkedIn link. Copy it from their profile page.");
  if (data.email && !isEmailAddress(data.email)) throw new ActionError("That isn't an email address.");
  return { ...data, linkedinUrl };
}

/** The people on an application, or everyone when no application is given, newest first. */
export async function listContacts(applicationId?: string, db: PrismaClient = prisma): Promise<ContactView[]> {
  const rows = await db.contact.findMany({
    where: applicationId ? { applicationId } : {},
    include: withMessages,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(contactView);
}

export async function getContact(id: string, db: PrismaClient = prisma): Promise<ContactView> {
  const row = await db.contact.findUnique({ where: { id }, include: withMessages });
  if (!row) throw new ActionError(GONE);
  return contactView(row);
}

/** Adds someone to an application; the company is the application's unless given. */
export async function addContact(input: ContactInput, applicationId: string | null, db: PrismaClient = prisma): Promise<ContactView> {
  const data = cleaned(input);
  let company = data.company;
  if (applicationId) {
    const application = await db.application.findUnique({ where: { id: applicationId }, select: { company: true } });
    if (!application) throw new ActionError("That application is no longer there.");
    company ||= application.company;
  }
  const row = await db.contact.create({ data: { ...data, company, applicationId }, include: withMessages });
  return contactView(row);
}

export async function updateContact(id: string, input: ContactInput, db: PrismaClient = prisma): Promise<ContactView> {
  const data = cleaned(input);
  const { count } = await db.contact.updateMany({ where: { id }, data });
  if (!count) throw new ActionError(GONE);
  return getContact(id, db);
}

export async function deleteContact(id: string, db: PrismaClient = prisma): Promise<void> {
  await db.contact.deleteMany({ where: { id } });
}

/** Keeps a note as a draft: drafted by the AI (`writtenWith`) or typed. */
export async function saveDraft(
  contactId: string,
  { channel, subject = "", body, writtenWith = null }: { channel: OutreachChannel; subject?: string; body: string; writtenWith?: string | null },
  db: PrismaClient = prisma,
): Promise<OutreachMessageView> {
  if (!(await db.contact.count({ where: { id: contactId } }))) throw new ActionError(GONE);
  const row = await db.outreachMessage.create({ data: { contactId, channel, subject: channel === "EMAIL" ? subject.trim() : "", body: body.trim(), writtenWith } });
  return messageView(row);
}

/** Edits a note's text. Sent notes stay as they went. */
export async function editMessage(id: string, { subject, body }: { subject?: string; body: string }, db: PrismaClient = prisma): Promise<OutreachMessageView> {
  const current = await db.outreachMessage.findUnique({ where: { id } });
  if (!current) throw new ActionError(MESSAGE_GONE);
  if (current.status !== "DRAFT") throw new ActionError("This note was sent already, so it stays as it went.");
  const row = await db.outreachMessage.update({ where: { id }, data: { body: body.trim(), subject: current.channel === "EMAIL" ? (subject ?? current.subject).trim() : "" } });
  return messageView(row);
}

/** The user sent it (outside Dossier): a follow-up is due in a week unless they answer. */
export async function markSent(id: string, now = new Date(), db: PrismaClient = prisma): Promise<OutreachMessageView> {
  const current = await db.outreachMessage.findUnique({ where: { id } });
  if (!current) throw new ActionError(MESSAGE_GONE);
  if (!current.body.trim()) throw new ActionError("The note is empty.");
  const row = await db.outreachMessage.update({
    where: { id },
    data: { status: "SENT", sentAt: current.sentAt ?? now, followUpAt: new Date(now.getTime() + FOLLOW_UP_DAYS * DAY_MS), repliedAt: null },
  });
  return messageView(row);
}

/** They answered: no follow-up. */
export async function markReplied(id: string, now = new Date(), db: PrismaClient = prisma): Promise<OutreachMessageView> {
  const current = await db.outreachMessage.findUnique({ where: { id } });
  if (!current) throw new ActionError(MESSAGE_GONE);
  const row = await db.outreachMessage.update({ where: { id }, data: { status: "REPLIED", sentAt: current.sentAt ?? now, repliedAt: now, followUpAt: null } });
  return messageView(row);
}

/** Moves the follow-up `days` from now, or drops it with null. */
export async function setFollowUp(id: string, days: number | null, now = new Date(), db: PrismaClient = prisma): Promise<OutreachMessageView> {
  const current = await db.outreachMessage.findUnique({ where: { id } });
  if (!current) throw new ActionError(MESSAGE_GONE);
  if (current.status !== "SENT") throw new ActionError("Only a sent note waits for an answer.");
  const row = await db.outreachMessage.update({ where: { id }, data: { followUpAt: days === null ? null : new Date(now.getTime() + days * DAY_MS) } });
  return messageView(row);
}

export async function deleteMessage(id: string, db: PrismaClient = prisma): Promise<void> {
  await db.outreachMessage.deleteMany({ where: { id } });
}

export type FollowUp = { contact: Pick<ContactView, "id" | "name" | "title" | "company" | "linkedinUrl" | "applicationId">; message: OutreachMessageView; applicationTitle: string | null };

/** Sent notes still waiting for an answer whose follow-up is due, oldest first. */
export async function dueFollowUps(now = new Date(), db: PrismaClient = prisma): Promise<FollowUp[]> {
  const rows = await db.outreachMessage.findMany({
    where: { status: "SENT", followUpAt: { lte: now } },
    include: { contact: { include: { application: { select: { title: true, company: true } } } } },
    orderBy: [{ followUpAt: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    contact: { id: row.contact.id, name: row.contact.name, title: row.contact.title, company: row.contact.company, linkedinUrl: row.contact.linkedinUrl, applicationId: row.contact.applicationId },
    message: messageView(row),
    applicationTitle: row.contact.application ? [row.contact.application.title, row.contact.application.company].filter(Boolean).join(" at ") : null,
  }));
}

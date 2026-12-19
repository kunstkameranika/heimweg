import type { OutreachChannel, OutreachStatus } from "@/generated/prisma/enums";

// Outreach: the people the user writes to about an application, and the
// notes Dossier drafts for them. Browser-safe. The user always sends the
// note themselves (LinkedIn has no way for apps to send messages).

/** LinkedIn's limit for a connection request's note. */
export const LINKEDIN_NOTE_LIMIT = 300;
/** A follow-up is due this many days after sending, unless they've answered. */
export const FOLLOW_UP_DAYS = 7;

export const CHANNELS: { value: OutreachChannel; label: string; hint: string }[] = [
  { value: "LINKEDIN_NOTE", label: "LinkedIn connection note", hint: `Up to ${LINKEDIN_NOTE_LIMIT} characters, with the connection request` },
  { value: "LINKEDIN_MESSAGE", label: "LinkedIn message", hint: "For someone you're already connected with" },
  { value: "EMAIL", label: "Email", hint: "With a subject line" },
  { value: "INTRO_REQUEST", label: "Ask for an intro", hint: "To your mutual connection, asking them to introduce you" },
];

export const channelLabel = (channel: OutreachChannel) => CHANNELS.find((entry) => entry.value === channel)?.label ?? channel;

export type OutreachMessageView = {
  id: string;
  channel: OutreachChannel;
  subject: string;
  body: string;
  status: OutreachStatus;
  sentAt: string | null;
  repliedAt: string | null;
  followUpAt: string | null;
  drafted: boolean;
  createdAt: string;
};

export type ContactView = {
  id: string;
  name: string;
  title: string;
  company: string;
  linkedinUrl: string;
  email: string;
  relation: string;
  /** A mutual connection who could introduce the user. */
  via: string;
  applicationId: string | null;
  /** Newest first. */
  messages: OutreachMessageView[];
};

/** A LinkedIn profile link, or "" when it isn't one. */
export function linkedinProfileUrl(value: string): string {
  const text = value.trim();
  if (!text) return "";
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return "";
  url.protocol = "https:";
  url.hash = "";
  url.search = "";
  return url.toString();
}

/** Whether a follow-up is due by `now`. */
export const followUpDue = (message: Pick<OutreachMessageView, "status" | "followUpAt">, now: Date) =>
  message.status === "SENT" && message.followUpAt !== null && Date.parse(message.followUpAt) <= now.getTime();

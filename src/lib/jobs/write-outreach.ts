import "server-only";

import { z } from "zod";

import { OutreachChannel } from "@/generated/prisma/enums";
import { getAiProvider } from "@/lib/ai";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { writeOutreach } from "@/lib/ai/tasks";
import { extractedOf, matchSchema } from "@/lib/application-data";
import { saveDraft } from "@/lib/outreach/store";
import { prisma } from "@/lib/prisma";
import { loadFactTexts, loadProfile } from "@/lib/profile-data";

import { defineJob } from "./runner";

/** The key of a contact's note being drafted, to follow it after a reload. */
export const outreachJobKey = (contactId: string) => `outreach:${contactId}`;

/**
 * Drafts a note to a contact (outreach), in the candidate's voice, about the
 * application the contact is on, and keeps it as a draft. The user edits
 * and sends it themselves.
 */
export const writeOutreachJob = defineJob({
  type: "write-outreach",
  input: z.object({
    contactId: z.string().min(1),
    channel: z.enum(OutreachChannel),
    /** A line for this note only, e.g. "mention we met at Factory". */
    hint: z.string().max(500).default(""),
  }),
  result: z.object({ messageId: z.string() }),
  async run({ contactId, channel, hint }, { step, signal }) {
    await step("Writing the note");
    const contact = await prisma.contact.findUniqueOrThrow({ where: { id: contactId }, include: { application: true } });
    const application = contact.application;
    const match = application ? matchSchema.safeParse(application.match) : null;
    const [provider, options, profile, applicationFacts] = await Promise.all([
      getAiProvider(),
      loadTaskOptions(),
      loadProfile(),
      application ? loadFactTexts(application.id) : Promise.resolve([]),
    ]);
    const { data, promptVersion } = await writeOutreach(
      provider,
      {
        profile,
        job: application ? { extracted: extractedOf(application), match: match?.success ? match.data : null, applied: application.status !== "DRAFT" } : null,
        contact: { name: contact.name, title: contact.title, company: contact.company, relation: contact.relation, via: contact.via },
        channel,
        facts: hint.trim() ? [...applicationFacts, hint.trim()] : applicationFacts,
      },
      { ...options, language: application?.language || options.language, signal },
    );
    const message = await saveDraft(contactId, { channel, subject: data.subject, body: data.body, writtenWith: promptVersion });
    return { messageId: message.id };
  },
});

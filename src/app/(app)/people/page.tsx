import type { Metadata } from "next";

import { isAiConfigured } from "@/lib/ai/config";
import { connectionStats } from "@/lib/connections/store";
import { dueFollowUps, listContacts } from "@/lib/outreach/store";
import { prisma } from "@/lib/prisma";

import { PeopleScreen } from "./people-screen";

export const metadata: Metadata = { title: "People" };

/** Outreach: everyone the user is writing to, follow-ups due first. */
export default async function PeoplePage() {
  const [contacts, followUps, aiReady, stats] = await Promise.all([listContacts(), dueFollowUps(), isAiConfigured(), connectionStats()]);
  const applicationIds = [...new Set(contacts.map((contact) => contact.applicationId).filter((id): id is string => id !== null))];
  const applications = await prisma.application.findMany({ where: { id: { in: applicationIds } }, select: { id: true, title: true, company: true } });
  return (
    <PeopleScreen
      contacts={contacts}
      followUps={followUps.map(({ contact, message }) => ({ contactId: contact.id, name: contact.name, messageId: message.id }))}
      applications={Object.fromEntries(applications.map((application) => [application.id, [application.title, application.company].filter(Boolean).join(" at ")]))}
      aiReady={aiReady}
      connections={stats}
    />
  );
}

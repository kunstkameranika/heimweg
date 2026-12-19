"use client";

import Link from "next/link";
import { useState } from "react";

import { ConnectionsImport } from "@/components/outreach/connections-import";
import { PersonCard } from "@/components/outreach/person-card";
import { PersonForm } from "@/components/outreach/person-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ConnectionStats } from "@/lib/connections/store";
import type { ContactView } from "@/lib/outreach/types";

/**
 * People: everyone the user is reaching out to, across applications, with
 * the follow-ups due on top. A person can be added here too, without an
 * application, e.g. someone in a company to keep in touch with.
 */
export function PeopleScreen({
  contacts,
  followUps,
  applications,
  aiReady,
  connections,
}: {
  contacts: ContactView[];
  followUps: { contactId: string; name: string; messageId: string }[];
  applications: Record<string, string>;
  aiReady: boolean;
  connections: ConnectionStats;
}) {
  const [people, setPeople] = useState(contacts);
  const [received, setReceived] = useState(contacts);
  const [adding, setAdding] = useState(false);
  if (received !== contacts) {
    setReceived(contacts);
    setPeople(contacts);
  }
  const due = new Set(followUps.map((entry) => entry.contactId));
  const ordered = [...people.filter((contact) => due.has(contact.id)), ...people.filter((contact) => !due.has(contact.id))];

  return (
    <div className="flex flex-1 flex-col items-center gap-4 overflow-auto px-4 pt-11 pb-16 sm:px-10">
      <div className="flex w-full max-w-[720px] flex-col gap-1.5">
        <h1 className="font-serif text-section">People</h1>
        <p className="text-sm text-pretty text-muted">
          The people you&apos;re writing to about jobs. Dossier drafts each note in your voice and keeps track; you send it on LinkedIn or by email.
        </p>
      </div>

      {followUps.length > 0 && (
        <p role="status" className="w-full max-w-[720px] rounded-card bg-warning-surface px-4 py-3 text-meta text-warning">
          {followUps.length === 1 ? `Time to follow up with ${followUps[0].name}.` : `Time to follow up with ${followUps.length} people.`} They&apos;re first below.
        </p>
      )}

      <div className="flex w-full max-w-[720px] flex-col gap-4">
        <ConnectionsImport stats={connections} />
        {adding ? (
          <Card padding="none" className="px-6 py-5">
            <PersonForm
              onSaved={(contact) => {
                setPeople((rows) => [contact, ...rows]);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          </Card>
        ) : (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add a person
          </Button>
        )}
        {ordered.length === 0 && !adding && (
          <p className="text-meta text-muted">Nobody yet. Add people from an application&apos;s People tab, or here.</p>
        )}
        {ordered.map((contact) => (
          <PersonCard
            key={contact.id}
            initial={contact}
            aiReady={aiReady}
            onRemoved={(id) => setPeople((rows) => rows.filter((row) => row.id !== id))}
            context={
              contact.applicationId && applications[contact.applicationId] ? (
                <Link href={`/applications/${contact.applicationId}?tab=people`} className="text-meta text-muted underline underline-offset-2">
                  About: {applications[contact.applicationId]}
                </Link>
              ) : null
            }
          />
        ))}
      </div>
    </div>
  );
}

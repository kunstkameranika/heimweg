"use client";

import { useState } from "react";

import { PersonCard } from "@/components/outreach/person-card";
import { KnownPeople } from "@/components/outreach/known-people";
import { PersonForm } from "@/components/outreach/person-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ConnectionView } from "@/lib/connections/store";
import type { ContactView } from "@/lib/outreach/types";

/**
 * The People tab: whom the user is reaching out to about this job, with a
 * note drafted for each in their voice. Dossier keeps track; the user sends.
 */
export function PeopleTab({
  applicationId,
  company,
  contacts,
  aiReady,
  connections,
}: {
  applicationId: string;
  company: string;
  contacts: ContactView[];
  aiReady: boolean;
  /** Imported LinkedIn connections at the company, and whether any are imported at all. */
  connections: { atCompany: ConnectionView[]; imported: boolean };
}) {
  const [people, setPeople] = useState(contacts);
  const [received, setReceived] = useState(contacts);
  const [adding, setAdding] = useState(contacts.length === 0);
  if (received !== contacts) {
    setReceived(contacts);
    setPeople(contacts);
  }

  return (
    <div className="flex flex-1 flex-col items-center gap-4 overflow-auto bg-canvas px-4 pt-11 pb-16 sm:px-10">
      <div className="flex w-full max-w-[720px] flex-col gap-1">
        <h2 className="text-field font-medium">People</h2>
        <p className="text-meta text-muted">
          Someone at {company || "the company"} worth writing to: the hiring manager, a team lead, or someone you know there. Dossier drafts a note in your voice;
          you send it on LinkedIn or by email, then mark it sent, and Dossier reminds you to follow up after a week.
        </p>
      </div>
      <div className="flex w-full max-w-[720px] flex-col gap-4">
        <KnownPeople
          applicationId={applicationId}
          company={company}
          connections={connections.atCompany}
          imported={connections.imported}
          added={people.map((person) => person.linkedinUrl).filter(Boolean)}
          onAdded={(contact) => setPeople((rows) => [contact, ...rows])}
        />
        {people.map((contact) => (
          <PersonCard key={contact.id} initial={contact} aiReady={aiReady} onRemoved={(id) => setPeople((rows) => rows.filter((row) => row.id !== id))} />
        ))}
        {adding ? (
          <Card padding="none" className="px-6 py-5">
            <PersonForm
              applicationId={applicationId}
              initial={{ company }}
              onSaved={(contact) => {
                setPeople((rows) => [contact, ...rows]);
                setAdding(false);
              }}
              onCancel={people.length > 0 ? () => setAdding(false) : undefined}
            />
          </Card>
        ) : (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add a person
          </Button>
        )}
      </div>
    </div>
  );
}

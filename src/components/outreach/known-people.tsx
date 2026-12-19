"use client";

import { useTransition } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { secondDegreeSearchUrl } from "@/lib/connections/match";
import type { ConnectionView } from "@/lib/connections/store";
import type { ContactView } from "@/lib/outreach/types";

import { addConnectionAsPerson } from "@/app/(app)/people/actions";

/**
 * Who the user knows at the application's company (imported LinkedIn
 * connections), to add to its People with one click, and LinkedIn's search
 * for 2nd-degree people there, for an intro.
 */
export function KnownPeople({
  applicationId,
  company,
  connections,
  imported,
  added,
  onAdded,
}: {
  applicationId: string;
  company: string;
  connections: ConnectionView[];
  imported: boolean;
  /** Profile links already among the application's People. */
  added: string[];
  onAdded: (contact: ContactView) => void;
}) {
  const [pending, startTransition] = useTransition();
  if (!company.trim()) return null;
  const add = (connectionId: string) =>
    startTransition(async () => {
      const result = toastResult(await addConnectionAsPerson({ applicationId, connectionId }));
      if (result.ok) onAdded(result.data);
    });

  return (
    <Card padding="none" className="flex flex-col gap-3 px-6 py-5">
      <h3 className="text-field font-medium">Your way in at {company}</h3>
      {connections.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {connections.map((connection) => (
            <li key={connection.id} className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm">
                {connection.profileUrl ? (
                  <a href={connection.profileUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    {connection.name}
                  </a>
                ) : (
                  connection.name
                )}
                {connection.position && <span className="text-muted"> · {connection.position}</span>}
              </span>
              <Button variant="secondary" size="sm" disabled={pending || (!!connection.profileUrl && added.includes(connection.profileUrl))} onClick={() => add(connection.id)}>
                {connection.profileUrl && added.includes(connection.profileUrl) ? "Added" : "Add to People"}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-muted">
          {imported
            ? `None of your imported LinkedIn connections works at ${company}.`
            : "Import your LinkedIn connections on the People screen to see who you know here."}
        </p>
      )}
      <p className="text-meta text-muted">
        <a href={secondDegreeSearchUrl(company)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          See your 2nd-degree connections at {company} on LinkedIn ↗
        </a>{" "}
        LinkedIn shows who you have in common. Add the person here with that mutual connection, and Dossier drafts the intro request.
      </p>
    </Card>
  );
}

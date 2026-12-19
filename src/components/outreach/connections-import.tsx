"use client";

import { useRef, useState, useTransition } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IMPORT_BATCH, parseConnectionsCsv } from "@/lib/connections/csv";
import type { ConnectionStats } from "@/lib/connections/store";

import { deleteImportedConnections, importConnectionBatch } from "@/app/(app)/people/actions";

/**
 * Your LinkedIn connections, from LinkedIn's data export: the file is read
 * in the browser and sent in batches. Importing again updates them.
 */
export function ConnectionsImport({ stats }: { stats: ConnectionStats }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [current, setCurrent] = useState(stats);
  const [pending, startTransition] = useTransition();

  const importFile = async (file: File) => {
    const parsed = parseConnectionsCsv(await file.text());
    if ("error" in parsed) return toast(parsed.error);
    if (!parsed.rows.length) return toast("That file has no connections in it.");
    let added = 0;
    let updated = 0;
    let latest = current;
    for (let start = 0; start < parsed.rows.length; start += IMPORT_BATCH) {
      setProgress(`Importing ${Math.min(start + IMPORT_BATCH, parsed.rows.length)} of ${parsed.rows.length}…`);
      const result = await importConnectionBatch({ rows: parsed.rows.slice(start, start + IMPORT_BATCH) });
      if (!result.ok) {
        setProgress(null);
        return toast(result.error);
      }
      added += result.data.added;
      updated += result.data.updated;
      latest = result.data.stats;
    }
    setProgress(null);
    setCurrent(latest);
    toast(
      `${added} new ${added === 1 ? "connection" : "connections"}, ${updated} updated.` +
        (parsed.hasCompanies ? "" : " This export has no companies or titles, so the ones you imported before are kept."),
    );
  };

  const clear = () =>
    startTransition(async () => {
      const result = toastResult(await deleteImportedConnections({}));
      if (result.ok) setCurrent({ count: 0, withCompany: 0, lastImport: null });
    });

  return (
    <Card padding="none" className="flex flex-col gap-3 px-6 py-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-field font-medium">Your LinkedIn connections</h2>
        <p className="text-meta text-muted">
          {current.count > 0
            ? `${current.count} imported${current.withCompany < current.count ? `, ${current.withCompany} with their company` : ""}. Applications show who you know at the company.`
            : "Import them to see who you know at each company you apply to."}{" "}
          Get the file from LinkedIn: Settings &amp; Privacy → Data privacy → Get a copy of your data, then Connections.csv from the ZIP. It stays on your server.
          Import a new export every month or so: it updates what&apos;s here.
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        aria-label="Connections file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importFile(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="secondary" disabled={progress !== null || pending} onClick={() => input.current?.click()}>
          {progress ?? (current.count > 0 ? "Import a newer export" : "Import Connections.csv")}
        </Button>
        {current.count > 0 && (
          <Button variant="danger-text" size="sm" disabled={progress !== null || pending} onClick={clear}>
            Delete imported connections
          </Button>
        )}
      </div>
    </Card>
  );
}

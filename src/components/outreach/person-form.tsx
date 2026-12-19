"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ContactView } from "@/lib/outreach/types";

import { addPerson, updatePerson } from "@/app/(app)/people/actions";

const EMPTY = { name: "", title: "", company: "", linkedinUrl: "", email: "", relation: "", via: "" };

/** Adds a person (to an application, or on their own), or edits one when `personId` is given. */
export function PersonForm({
  initial,
  applicationId = null,
  personId,
  submitLabel = "Add person",
  onSaved,
  onCancel,
}: {
  initial?: Partial<ContactView>;
  applicationId?: string | null;
  personId?: string;
  submitLabel?: string;
  onSaved: (contact: ContactView) => void;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState({ ...EMPTY, ...pick(initial) });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (name: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement>) => setFields({ ...fields, [name]: event.target.value });

  return (
    <form
      aria-label={personId ? `Edit ${initial?.name ?? "person"}` : "Add a person"}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          setError(null);
          const result = personId ? await updatePerson({ id: personId, contact: fields }) : await addPerson({ applicationId, contact: fields });
          if (!result.ok) return setError(result.error);
          onSaved(result.data);
          if (!personId) setFields(EMPTY);
        });
      }}
    >
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <Input label="Name" value={fields.name} maxLength={200} onChange={set("name")} />
        <Input label="Their role" placeholder="e.g. Head of Sales" value={fields.title} maxLength={200} onChange={set("title")} />
        <Input label="LinkedIn profile link" placeholder="https://www.linkedin.com/in/…" spellCheck={false} value={fields.linkedinUrl} maxLength={500} onChange={set("linkedinUrl")} />
        <Input label="Email (optional)" type="email" spellCheck={false} value={fields.email} maxLength={320} onChange={set("email")} />
        <Input label="Company" hint={applicationId ? "The application's, unless you change it" : undefined} value={fields.company} maxLength={200} onChange={set("company")} />
        <Input label="How you know them (optional)" placeholder="e.g. former colleague at Factory" value={fields.relation} maxLength={500} onChange={set("relation")} />
        <Input
          label="Mutual connection (optional)"
          hint="Someone you know who knows them, for an intro"
          placeholder="e.g. Sebastian Brehm"
          value={fields.via}
          maxLength={200}
          onChange={set("via")}
        />
      </fieldset>
      {error && (
        <p role="alert" className="text-meta text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !fields.name.trim()}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function pick(contact?: Partial<ContactView>) {
  if (!contact) return {};
  const { name = "", title = "", company = "", linkedinUrl = "", email = "", relation = "", via = "" } = contact;
  return { name, title, company, linkedinUrl, email, relation, via };
}

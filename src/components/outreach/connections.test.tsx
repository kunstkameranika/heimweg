import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";
import type { ConnectionView } from "@/lib/connections/store";

import { addConnectionAsPerson, deleteImportedConnections, importConnectionBatch } from "@/app/(app)/people/actions";

import { ConnectionsImport } from "./connections-import";
import { KnownPeople } from "./known-people";

vi.mock("@/app/(app)/people/actions", () => ({ importConnectionBatch: vi.fn(), deleteImportedConnections: vi.fn(), addConnectionAsPerson: vi.fn() }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: { ok: boolean }) => result }));

const csv = (rows: string[]) => new File([`Notes:\n"x"\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\n${rows.join("\n")}\n`], "Connections.csv", { type: "text/csv" });
const sarah: ConnectionView = { id: "k1", name: "Sarah S", company: "Black Forest Labs", position: "Chief of Staff", profileUrl: "https://www.linkedin.com/in/sarah", connectedOn: null };

beforeEach(() => vi.clearAllMocks());

describe("ConnectionsImport", () => {
  it("reads Connections.csv in the browser and sends it in batches", async () => {
    const user = userEvent.setup();
    render(<ConnectionsImport stats={{ count: 0, withCompany: 0, lastImport: null }} />);
    expect(screen.getByText(/Import them to see who you know/)).toBeInTheDocument();
    vi.mocked(importConnectionBatch).mockResolvedValue({ ok: true, data: { added: 300, updated: 0, stats: { count: 600, withCompany: 550, lastImport: "2026-12-19T10:00:00Z" } } });
    const rows = Array.from({ length: 600 }, (_, i) => `P${i},Q,https://www.linkedin.com/in/p${i},,Acme,Role,01 Jan 2024`);
    await user.upload(screen.getByLabelText("Connections file"), csv(rows));
    expect(importConnectionBatch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(importConnectionBatch).mock.calls[0][0].rows).toHaveLength(500);
    expect(toast).toHaveBeenCalledWith("600 new connections, 0 updated.");
    expect(await screen.findByText(/600 imported, 550 with their company/)).toBeInTheDocument();
  });

  it("says when a file isn't the export, or has no companies, and deletes imports", async () => {
    const user = userEvent.setup();
    render(<ConnectionsImport stats={{ count: 5, withCompany: 5, lastImport: "2026-12-19T10:00:00Z" }} />);
    await user.upload(screen.getByLabelText("Connections file"), new File(["a,b\n1,2"], "x.csv", { type: "text/csv" }));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("isn't LinkedIn's Connections.csv"));
    vi.mocked(importConnectionBatch).mockResolvedValueOnce({ ok: true, data: { added: 0, updated: 1, stats: { count: 5, withCompany: 5, lastImport: "2026-12-19T10:00:00Z" } } });
    await user.upload(screen.getByLabelText("Connections file"), new File(["First Name,Last Name,URL\nA,B,https://www.linkedin.com/in/ab\n"], "c.csv", { type: "text/csv" }));
    expect(toast).toHaveBeenCalledWith("0 new connections, 1 updated. This export has no companies or titles, so the ones you imported before are kept.");
    vi.mocked(deleteImportedConnections).mockResolvedValueOnce({ ok: true, data: 5 });
    await user.click(screen.getByRole("button", { name: "Delete imported connections" }));
    expect(await screen.findByText(/Import them to see who you know/)).toBeInTheDocument();
  });
});

describe("KnownPeople", () => {
  it("lists who you know there, adds them to People, and links to 2nd-degree search", async () => {
    const user = userEvent.setup();
    const added = vi.fn();
    render(<KnownPeople applicationId="app-1" company="Black Forest Labs" connections={[sarah]} imported added={[]} onAdded={added} />);
    expect(screen.getByRole("link", { name: "Sarah S" })).toHaveAttribute("href", sarah.profileUrl);
    expect(screen.getByRole("link", { name: /2nd-degree connections at Black Forest Labs/ }).getAttribute("href")).toContain("network=");
    vi.mocked(addConnectionAsPerson).mockResolvedValueOnce({ ok: true, data: { id: "c1" } as never });
    await user.click(screen.getByRole("button", { name: "Add to People" }));
    expect(addConnectionAsPerson).toHaveBeenCalledWith({ applicationId: "app-1", connectionId: "k1" });
    expect(added).toHaveBeenCalledWith({ id: "c1" });
  });

  it("says when nobody is known yet, and shows people already added", () => {
    const { rerender } = render(<KnownPeople applicationId="a" company="Acme" connections={[]} imported={false} added={[]} onAdded={vi.fn()} />);
    expect(screen.getByText(/Import your LinkedIn connections/)).toBeInTheDocument();
    rerender(<KnownPeople applicationId="a" company="Acme" connections={[]} imported added={[]} onAdded={vi.fn()} />);
    expect(screen.getByText("None of your imported LinkedIn connections works at Acme.")).toBeInTheDocument();
    rerender(<KnownPeople applicationId="a" company="Acme" connections={[sarah]} imported added={[sarah.profileUrl]} onAdded={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Added" })).toBeDisabled();
    rerender(<KnownPeople applicationId="a" company=" " connections={[]} imported added={[]} onAdded={vi.fn()} />);
    expect(screen.queryByText(/Your way in/)).not.toBeInTheDocument();
  });
});

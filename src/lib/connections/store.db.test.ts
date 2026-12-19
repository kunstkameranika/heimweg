import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import type { ConnectionRow } from "./csv";
import { clearConnections, connectionCounts, connectionsAt, connectionStats, getConnection, importConnections } from "./store";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const prisma = () => db.client!;

const row = (change: Partial<ConnectionRow>): ConnectionRow => ({ firstName: "Sarah", lastName: "S", profileUrl: "https://www.linkedin.com/in/sarah", email: "", company: "Black Forest Labs GmbH", position: "Chief of Staff", connectedOn: "2024-05-01", ...change });

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("LinkedIn connections", () => {
  it("imports, then updates in place, keeping companies a newer export leaves out", async () => {
    expect(await importConnections([row({}), row({ firstName: "Rami", profileUrl: "", company: "One Hundred Berlin", position: "" })])).toEqual({ added: 2, updated: 0 });
    expect(await importConnections([row({ profileUrl: "http://www.linkedin.com/in/sarah/", company: "", position: "", connectedOn: "" }), row({ firstName: "Rami", profileUrl: "", company: "" })])).toEqual({ added: 0, updated: 2 });
    const [sarah] = await connectionsAt("Black Forest Labs");
    expect(sarah).toMatchObject({ name: "Sarah S", company: "Black Forest Labs GmbH", position: "Chief of Staff", connectedOn: "2024-05-01" });
    expect(await getConnection(sarah.id)).toEqual(sarah);
    expect(await connectionStats()).toMatchObject({ count: 2, withCompany: 2, lastImport: expect.any(String) });
  });

  it("counts people per company and finds nobody for an empty name", async () => {
    await importConnections([row({}), row({ firstName: "B", profileUrl: "https://www.linkedin.com/in/b", company: "OpenAI" }), row({ firstName: "C", profileUrl: "https://www.linkedin.com/in/c", company: "" })]);
    expect(await connectionCounts(["Black Forest Labs", "OpenAI", "Mistral AI"])).toEqual({ "Black Forest Labs": 1, OpenAI: 1, "Mistral AI": 0 });
    expect(await connectionCounts([])).toEqual({});
    expect(await connectionsAt(" ")).toEqual([]);
    expect(await getConnection("gone")).toBeNull();
    expect(await clearConnections()).toBe(3);
    expect(await connectionStats()).toEqual({ count: 0, withCompany: 0, lastImport: null });
  });
});

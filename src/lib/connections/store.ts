import "server-only";

import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

import { IMPORT_BATCH, type ConnectionRow } from "./csv";
import { sameCompany } from "./match";

// The user's LinkedIn connections, imported from LinkedIn's data export.
// Importing again updates them in place. A newer export without companies
// or titles (LinkedIn drops them from 20 December 2026) keeps the ones known.

export { IMPORT_BATCH };

export const connectionRowSchema = z.object({
  firstName: z.string().max(200),
  lastName: z.string().max(200),
  profileUrl: z.string().max(500),
  email: z.string().max(320),
  company: z.string().max(300),
  position: z.string().max(300),
  connectedOn: z.union([z.iso.date(), z.literal("")]),
});

export type ConnectionView = { id: string; name: string; company: string; position: string; profileUrl: string; connectedOn: string | null };

const view = (row: { id: string; firstName: string; lastName: string; company: string; position: string; profileUrl: string; connectedOn: Date | null }): ConnectionView => ({
  id: row.id,
  name: [row.firstName, row.lastName].filter(Boolean).join(" "),
  company: row.company,
  position: row.position,
  profileUrl: row.profileUrl,
  connectedOn: row.connectedOn?.toISOString().slice(0, 10) ?? null,
});

/** A profile link as stored: https, without a query or trailing slash. */
const canonical = (url: string) => url.trim().replace(/^http:/i, "https:").replace(/[?#].*$/, "").replace(/\/+$/, "");
const profileKey = (url: string) => canonical(url).toLowerCase();

/** Adds or updates one batch of rows; says how many were new and how many known. */
export async function importConnections(rows: ConnectionRow[], db: PrismaClient = prisma): Promise<{ added: number; updated: number }> {
  const valid = rows.map((row) => connectionRowSchema.parse(row)).slice(0, IMPORT_BATCH).map((row) => ({ ...row, profileUrl: row.profileUrl ? canonical(row.profileUrl) : "" }));
  let added = 0;
  let updated = 0;
  await db.$transaction(async (tx) => {
    const urls = valid.map((row) => row.profileUrl).filter(Boolean);
    const names = valid.filter((row) => !row.profileUrl).map((row) => ({ firstName: row.firstName, lastName: row.lastName }));
    const existing = await tx.connection.findMany({ where: { OR: [{ profileUrl: { in: urls } }, ...names] } });
    const byUrl = new Map(existing.filter((row) => row.profileUrl).map((row) => [profileKey(row.profileUrl), row]));
    const byName = new Map(existing.map((row) => [`${row.firstName}\u0000${row.lastName}`.toLowerCase(), row]));
    for (const row of valid) {
      const known = row.profileUrl ? byUrl.get(profileKey(row.profileUrl)) : byName.get(`${row.firstName}\u0000${row.lastName}`.toLowerCase());
      const data = {
        firstName: row.firstName,
        lastName: row.lastName,
        profileUrl: row.profileUrl || known?.profileUrl || "",
        email: row.email || known?.email || "",
        // A newer export may leave these empty: keep what's known.
        company: row.company || known?.company || "",
        position: row.position || known?.position || "",
        connectedOn: row.connectedOn ? new Date(`${row.connectedOn}T00:00:00Z`) : (known?.connectedOn ?? null),
      };
      if (known) {
        await tx.connection.update({ where: { id: known.id }, data });
        updated += 1;
      } else {
        const created = await tx.connection.create({ data });
        if (created.profileUrl) byUrl.set(profileKey(created.profileUrl), created);
        else byName.set(`${created.firstName}\u0000${created.lastName}`.toLowerCase(), created);
        added += 1;
      }
    }
  });
  return { added, updated };
}

export type ConnectionStats = { count: number; withCompany: number; lastImport: string | null };

export async function connectionStats(db: PrismaClient = prisma): Promise<ConnectionStats> {
  const [count, withCompany, last] = await Promise.all([
    db.connection.count(),
    db.connection.count({ where: { company: { not: "" } } }),
    db.connection.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
  ]);
  return { count, withCompany, lastImport: last?.updatedAt.toISOString() ?? null };
}

/** The connections who work at `company` now (as their export said), by name. */
export async function connectionsAt(company: string, db: PrismaClient = prisma): Promise<ConnectionView[]> {
  if (!company.trim()) return [];
  const rows = await db.connection.findMany({ where: { company: { not: "" } }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] });
  return rows.filter((row) => sameCompany(row.company, company)).map(view);
}

/** How many connections work at each of `companies`, by the name given. */
export async function connectionCounts(companies: string[], db: PrismaClient = prisma): Promise<Record<string, number>> {
  if (!companies.length) return {};
  const rows = await db.connection.findMany({ where: { company: { not: "" } }, select: { company: true } });
  return Object.fromEntries(companies.map((company) => [company, rows.filter((row) => sameCompany(row.company, company)).length]));
}

export async function getConnection(id: string, db: PrismaClient = prisma): Promise<ConnectionView | null> {
  const row = await db.connection.findUnique({ where: { id } });
  return row ? view(row) : null;
}

/** Everyone, for "Delete imported connections". */
export async function clearConnections(db: PrismaClient = prisma): Promise<number> {
  const { count } = await db.connection.deleteMany();
  return count;
}

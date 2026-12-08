import { Prisma } from "@prisma/client";
import crypto from "node:crypto";

type Row = Record<string, any>;

function cuid(): string {
  return "c" + crypto.randomBytes(10).toString("hex");
}

function matchWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (k === "OR" && Array.isArray(v)) {
      if (!v.some((sub) => matchWhere(row, sub))) return false;
      continue;
    }
    if (k === "AND" && Array.isArray(v)) {
      if (!v.every((sub) => matchWhere(row, sub))) return false;
      continue;
    }
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("lte" in v && !(row[k] <= v.lte)) return false;
      if ("lt" in v && !(row[k] < v.lt)) return false;
      if ("gte" in v && !(row[k] >= v.gte)) return false;
      if ("not" in v && row[k] === v.not) return false;
      if ("in" in v && !v.in.includes(row[k])) return false;
      if ("notIn" in v && v.notIn.includes(row[k])) return false;
      continue;
    }
    if (row[k] !== v) return false;
  }
  return true;
}

export function createMockPrisma() {
  const store = {
    owners: [] as Row[],
    sessions: [] as Row[],
    appSettings: [] as Row[],
    trackers: [] as Row[],
    trackerTheatres: [] as Row[],
    trackerPlatforms: [] as Row[],
    platformTargets: [] as Row[],
    monitoringLogs: [] as Row[],
    availabilityEvents: [] as Row[],
    notifications: [] as Row[],
    workerHeartbeats: [] as Row[],
  };

  function hydrateTracker(t: Row, include?: Row): Row {
    const out: Row = { ...t };
    if (!include) return out;
    if (include.theatres) {
      out.theatres = store.trackerTheatres.filter((th) => th.trackerId === t.id);
    }
    if (include.platforms) {
      const pf = store.trackerPlatforms.filter((p) => p.trackerId === t.id);
      out.platforms =
        typeof include.platforms === "object" && include.platforms.where
          ? pf.filter((p) => matchWhere(p, include.platforms.where))
          : pf;
    }
    if (include.platformTargets) {
      const pts = store.platformTargets.filter((pt) => pt.trackerId === t.id);
      out.platformTargets = pts.map((pt) => ({
        ...pt,
        ...(include.platformTargets?.include?.theatre
          ? {
              theatre: store.trackerTheatres.find((th) => th.id === pt.theatreId),
            }
          : {}),
      }));
    }
    if (include.monitoringLogs) {
      out.monitoringLogs = store.monitoringLogs
        .filter((l) => l.trackerId === t.id)
        .sort((a, b) => b.checkedAt.getTime() - a.checkedAt.getTime());
    }
    if (include.availabilityEvents) {
      out.availabilityEvents = store.availabilityEvents
        .filter((e) => e.trackerId === t.id)
        .sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime())
        .map((e) => ({
          ...e,
          notification: store.notifications.find((n) => n.availabilityEventId === e.id) ?? null,
          theatre: store.trackerTheatres.find((th) => th.id === e.theatreId) ?? null,
        }));
    }
    return out;
  }

  const client: any = {
    _store: store,
    async $queryRaw() {
      return [{ "?column?": 1 }];
    },
    async $connect() {},
    async $disconnect() {},
    async $transaction(arg: any) {
      if (typeof arg === "function") {
        return arg(client);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return arg;
    },
    owner: {
      async count() {
        return store.owners.length;
      },
      async findUnique({ where }: any) {
        return store.owners.find((o) => matchWhere(o, where)) ?? null;
      },
      async create({ data }: any) {
        const row = { id: cuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.owners.push(row);
        return row;
      },
      async update({ where, data }: any) {
        const row = store.owners.find((o) => matchWhere(o, where));
        Object.assign(row!, data, { updatedAt: new Date() });
        return row;
      },
    },
    session: {
      async create({ data }: any) {
        const row = { id: cuid(), createdAt: new Date(), lastSeenAt: new Date(), ...data };
        store.sessions.push(row);
        return row;
      },
      async findUnique({ where, include }: any) {
        const row = store.sessions.find((s) => matchWhere(s, where));
        if (!row) return null;
        if (include?.owner) {
          const owner = store.owners.find((o) => o.id === row.ownerId);
          return { ...row, owner: owner ? { id: owner.id, email: owner.email } : null };
        }
        return row;
      },
      async update({ where, data }: any) {
        const row = store.sessions.find((s) => matchWhere(s, where));
        if (row) Object.assign(row, data);
        return row;
      },
      async delete({ where }: any) {
        const idx = store.sessions.findIndex((s) => matchWhere(s, where));
        if (idx >= 0) store.sessions.splice(idx, 1);
      },
      async deleteMany({ where }: any) {
        const before = store.sessions.length;
        store.sessions = store.sessions.filter((s) => !matchWhere(s, where));
        return { count: before - store.sessions.length };
      },
    },
    appSettings: {
      async findUnique({ where }: any) {
        return store.appSettings.find((s) => matchWhere(s, where)) ?? null;
      },
      async create({ data }: any) {
        const row = { updatedAt: new Date(), ...data };
        store.appSettings.push(row);
        return row;
      },
      async upsert({ where, create, update }: any) {
        const existing = store.appSettings.find((s) => matchWhere(s, where));
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = { updatedAt: new Date(), ...create };
        store.appSettings.push(row);
        return row;
      },
    },
    tracker: {
      async findMany({ where, include, take }: any = {}) {
        let rows = store.trackers.filter((t) => matchWhere(t, where));
        if (take) rows = rows.slice(0, take);
        return rows.map((t) => hydrateTracker(t, include));
      },
      async findUnique({ where, include }: any) {
        const t = store.trackers.find((x) => matchWhere(x, where));
        return t ? hydrateTracker(t, include) : null;
      },
      async findUniqueOrThrow({ where, include }: any) {
        const res = await client.tracker.findUnique({ where, include });
        if (!res) throw new Error("Tracker not found");
        return res;
      },
      async create({ data }: any) {
        const row = {
          id: cuid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          lastCheckedAt: null,
          lockedAt: null,
          lockedBy: null,
          ...data,
        };
        store.trackers.push(row);
        return row;
      },
      async update({ where, data, include }: any) {
        const row = store.trackers.find((t) => matchWhere(t, where));
        if (!row) throw new Error("Tracker not found");
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateTracker(row, include);
      },
      async updateMany({ where, data }: any) {
        let count = 0;
        for (const t of store.trackers) {
          if (matchWhere(t, where)) {
            Object.assign(t, data);
            count++;
          }
        }
        return { count };
      },
      async delete({ where }: any) {
        const idx = store.trackers.findIndex((t) => matchWhere(t, where));
        if (idx >= 0) {
          const id = store.trackers[idx].id;
          store.trackers.splice(idx, 1);
          store.trackerTheatres = store.trackerTheatres.filter((x) => x.trackerId !== id);
          store.trackerPlatforms = store.trackerPlatforms.filter((x) => x.trackerId !== id);
          store.platformTargets = store.platformTargets.filter((x) => x.trackerId !== id);
        }
      },
    },
    trackerTheatre: {
      async create({ data }: any) {
        const row = { id: cuid(), ...data };
        store.trackerTheatres.push(row);
        return row;
      },
      async deleteMany({ where }: any) {
        store.trackerTheatres = store.trackerTheatres.filter((t) => !matchWhere(t, where));
      },
    },
    trackerPlatform: {
      async create({ data }: any) {
        const row = { id: cuid(), ...data };
        store.trackerPlatforms.push(row);
        return row;
      },
      async deleteMany({ where }: any) {
        store.trackerPlatforms = store.trackerPlatforms.filter((p) => !matchWhere(p, where));
      },
    },
    platformTarget: {
      async create({ data }: any) {
        const row = {
          id: cuid(),
          platformMovieId: null,
          platformTheatreId: null,
          verifiedBookingUrl: null,
          lastCheckedAt: null,
          consecutiveFailures: 0,
          backoffUntil: null,
          ...data,
        };
        store.platformTargets.push(row);
        return row;
      },
      async findMany({ where }: any = {}) {
        return store.platformTargets.filter((pt) => matchWhere(pt, where));
      },
      async update({ where, data }: any) {
        const row = store.platformTargets.find((pt) => matchWhere(pt, where));
        if (row) Object.assign(row, data);
        return row;
      },
      async updateMany({ where, data }: any) {
        let count = 0;
        for (const pt of store.platformTargets) {
          if (matchWhere(pt, where)) {
            Object.assign(pt, data);
            count++;
          }
        }
        return { count };
      },
      async deleteMany({ where }: any) {
        store.platformTargets = store.platformTargets.filter((pt) => !matchWhere(pt, where));
      },
      async upsert({ where, create, update }: any) {
        const key = where.trackerId_theatreId_platform;
        const existing = store.platformTargets.find(
          (pt) =>
            pt.trackerId === key.trackerId &&
            pt.theatreId === key.theatreId &&
            pt.platform === key.platform
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        return client.platformTarget.create({ data: create });
      },
    },
    monitoringLog: {
      async create({ data }: any) {
        const row = { id: cuid(), ...data };
        store.monitoringLogs.push(row);
        return row;
      },
      async findMany({ where, take, include }: any = {}) {
        let rows = store.monitoringLogs
          .filter((l) => matchWhere(l, where))
          .sort((a, b) => b.checkedAt.getTime() - a.checkedAt.getTime());
        if (take) rows = rows.slice(0, take);
        return rows.map((l) => ({
          ...l,
          ...(include?.tracker
            ? { tracker: store.trackers.find((t) => t.id === l.trackerId) }
            : {}),
          ...(include?.theatre
            ? { theatre: store.trackerTheatres.find((th) => th.id === l.theatreId) }
            : {}),
        }));
      },
      async deleteMany({ where }: any) {
        const before = store.monitoringLogs.length;
        store.monitoringLogs = store.monitoringLogs.filter((l) => !matchWhere(l, where));
        return { count: before - store.monitoringLogs.length };
      },
    },
    availabilityEvent: {
      async findUnique({ where }: any) {
        return store.availabilityEvents.find((e) => matchWhere(e, where)) ?? null;
      },
      async create({ data }: any) {
        if (store.availabilityEvents.some((e) => e.eventKey === data.eventKey)) {
          throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
            code: "P2002",
            clientVersion: "6.5.0",
          });
        }
        const row = { id: cuid(), ...data };
        store.availabilityEvents.push(row);
        return row;
      },
      async update({ where, data }: any) {
        const row = store.availabilityEvents.find((e) => matchWhere(e, where));
        if (row) Object.assign(row, data);
        return row;
      },
      async findMany({ take, include }: any = {}) {
        let rows = [...store.availabilityEvents].sort(
          (a, b) => b.detectedAt.getTime() - a.detectedAt.getTime()
        );
        if (take) rows = rows.slice(0, take);
        return rows.map((e) => ({
          ...e,
          ...(include?.tracker
            ? { tracker: store.trackers.find((t) => t.id === e.trackerId) }
            : {}),
          ...(include?.theatre
            ? { theatre: store.trackerTheatres.find((th) => th.id === e.theatreId) }
            : {}),
          ...(include?.notification
            ? {
                notification:
                  store.notifications.find((n) => n.availabilityEventId === e.id) ?? null,
              }
            : {}),
        }));
      },
    },
    notification: {
      async findUnique({ where, include }: any) {
        const row = store.notifications.find((n) => matchWhere(n, where));
        if (!row) return null;
        if (include?.availabilityEvent) {
          const ev = store.availabilityEvents.find(
            (e) => e.id === row.availabilityEventId
          );
          return { ...row, availabilityEvent: ev ?? null };
        }
        return row;
      },
      async create({ data }: any) {
        if (
          store.notifications.some(
            (n) => n.availabilityEventId === data.availabilityEventId
          )
        ) {
          throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
            code: "P2002",
            clientVersion: "6.5.0",
          });
        }
        const row = {
          id: cuid(),
          attemptCount: 0,
          lastError: null,
          nextRetryAt: null,
          providerMessageId: null,
          sentAt: null,
          createdAt: new Date(),
          ...data,
        };
        store.notifications.push(row);
        return row;
      },
      async update({ where, data }: any) {
        const row = store.notifications.find((n) => matchWhere(n, where));
        if (!row) return null;
        const next = { ...data };
        if (next.attemptCount && typeof next.attemptCount === "object" && "increment" in next.attemptCount) {
          next.attemptCount = row.attemptCount + next.attemptCount.increment;
        }
        Object.assign(row, next);
        return row;
      },
      async findMany({ where, take, include }: any = {}) {
        let rows = store.notifications
          .filter((n) => matchWhere(n, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (take) rows = rows.slice(0, take);
        return rows.map((n) => {
          if (!include?.availabilityEvent) return n;
          const ev = store.availabilityEvents.find(
            (e) => e.id === n.availabilityEventId
          );
          return {
            ...n,
            availabilityEvent: ev
              ? {
                  ...ev,
                  tracker: store.trackers.find((t) => t.id === ev.trackerId),
                  theatre: store.trackerTheatres.find((th) => th.id === ev.theatreId),
                }
              : null,
          };
        });
      },
    },
    workerHeartbeat: {
      async findFirst() {
        return store.workerHeartbeats[0] ?? null;
      },
      async upsert({ where, create, update }: any) {
        const existing = store.workerHeartbeats.find((h) => matchWhere(h, where));
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const row = { id: cuid(), ...create };
        store.workerHeartbeats.push(row);
        return row;
      },
    },
  };

  return client;
}

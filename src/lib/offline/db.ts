"use client";

import Dexie, { type Table } from "dexie";
import type { OfflineOperation } from "@/domain/sync/queue";

export interface CachedEntityRow {
  key: string; // `${entityType}:${id}`
  entityType: string;
  entityId: string;
  data: Record<string, unknown>;
  updatedAtUtc: string;
}

export interface LocalActiveTimer {
  id: string;
  title: string;
  definedOutput: string;
  measureSlug: string | null;
  startedAtUtc: string;
  syncedToServer: boolean;
}

export interface SyncMetaRow {
  key: string;
  value: string;
}

export interface LocalConflictRow {
  id: string;
  operationId: string;
  entityType: string;
  entityId: string;
  baseVersion: number | null;
  serverVersion: number;
  clientPayloadJson: Record<string, unknown>;
  serverSnapshotJson: Record<string, unknown>;
  status: "open" | "resolved";
  createdAt: string;
}

export class PersonalOsOfflineDb extends Dexie {
  entitiesCache!: Table<CachedEntityRow, string>;
  activeTimer!: Table<LocalActiveTimer, string>;
  opQueue!: Table<OfflineOperation, string>;
  syncMeta!: Table<SyncMetaRow, string>;
  conflicts!: Table<LocalConflictRow, string>;

  constructor() {
    super("personal_os_offline_v1");
    this.version(1).stores({
      entitiesCache: "key, entityType, entityId, updatedAtUtc",
      activeTimer: "id",
      opQueue: "operationId, status, nextRetryAt, clientCreatedAtUtc",
      syncMeta: "key",
      conflicts: "id, status, entityType, createdAt",
    });
  }
}

let dbSingleton: PersonalOsOfflineDb | null = null;

export function getOfflineDb(): PersonalOsOfflineDb {
  if (!dbSingleton) {
    dbSingleton = new PersonalOsOfflineDb();
  }
  return dbSingleton;
}

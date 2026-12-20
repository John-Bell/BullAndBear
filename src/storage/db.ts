import Dexie, { type EntityTable } from 'dexie';
import { z } from 'zod';
import ch01BasicsRaw from '../packs/ch01-basics.json';
import {
  ChapterPackSchema,
  validatePackString,
  type ChapterPack,
} from '../domain/schema';
import {
  createInitialRunState,
  getPortfolioSummary,
  type GameRunState,
} from '../domain/engine';

export const SAVE_SCHEMA_VERSION = 1 as const;
export const EXPORT_SCHEMA_VERSION = 1 as const;
export const BUILTIN_PACK_IDS = new Set<string>(['ch01-basics']);

export type PackSource = 'builtin' | 'url' | 'file';

export interface InstalledPackRecord {
  packId: string;
  packVersion: string;
  schemaVersion: number;
  sha256: string;
  source: PackSource;
  sourceUrl?: string;
  installedAt: string;
  pack: ChapterPack;
}

export interface ActiveRunRecord {
  runId: string;
  saveSchemaVersion: number;
  packId: string;
  packVersion: string;
  packSha256: string;
  frozenPackSnapshot: ChapterPack;
  state: GameRunState;
  updatedAt: string;
}

export interface CompletedDossierRecord {
  id: string;
  saveSchemaVersion: number;
  packId: string;
  packTitle: string;
  packVersion: string;
  completedAt: string;
  finalNetWorth: number;
  finalIndexValue: number;
  beatIndexPct: number;
  totalDividends: number;
  currencySymbol: string;
  conceptsUnlocked: string[];
}

export class BullAndBearDB extends Dexie {
  installedPacks!: EntityTable<InstalledPackRecord, 'packId'>;
  activeRuns!: EntityTable<ActiveRunRecord, 'runId'>;
  completedDossier!: EntityTable<CompletedDossierRecord, 'id'>;

  constructor(name = 'BullAndBearDB') {
    super(name);
    this.version(1).stores({
      installedPacks: 'packId, sha256, source, installedAt',
      activeRuns: 'runId, packId, updatedAt',
      completedDossier: 'id, packId, completedAt',
    });
  }
}

export const db = new BullAndBearDB();

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function generateId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Additive-only normalizer so older or partial save records always
 * hydrate safely with current defaults.
 */
export function normalizeActiveRunRecord(
  record: Partial<ActiveRunRecord> &
    Pick<ActiveRunRecord, 'runId' | 'packId' | 'frozenPackSnapshot' | 'state'>,
): ActiveRunRecord {
  const now = new Date().toISOString();
  const pack = record.frozenPackSnapshot;

  const defaultLastChangePct: Record<string, number | null> = {};
  const defaultDividends: Record<string, number> = {};
  const defaultPeRatios: Record<string, number | undefined> = {};
  for (const company of pack.companies) {
    defaultLastChangePct[company.id] = null;
    defaultDividends[company.id] = company.quarterlyDividend;
    defaultPeRatios[company.id] = company.initialPE;
  }

  const quarterCard =
    record.state.currentQuarter >= 1
      ? pack.deck[record.state.currentQuarter - 1]
      : undefined;

  const state: GameRunState = {
    ...record.state,
    startingCash:
      typeof record.state.startingCash === 'number'
        ? record.state.startingCash
        : pack.rules.startingCash,
    lastChangePct: record.state.lastChangePct ?? defaultLastChangePct,
    dividends: record.state.dividends ?? defaultDividends,
    peRatios: record.state.peRatios ?? defaultPeRatios,
    marketMood:
      record.state.marketMood ?? quarterCard?.marketMood ?? 'neutral',
    currentEventCard:
      record.state.currentEventCard !== undefined
        ? record.state.currentEventCard
        : quarterCard?.eventCard ?? null,
    queuedOrders: Array.isArray(record.state.queuedOrders)
      ? record.state.queuedOrders
      : [],
    recapHistory: Array.isArray(record.state.recapHistory)
      ? record.state.recapHistory
      : [],
    totalDividendsCollected:
      typeof record.state.totalDividendsCollected === 'number'
        ? record.state.totalDividendsCollected
        : 0,
    currencySymbol:
      record.state.currencySymbol ?? pack.rules.currencySymbol ?? '£',
    updatedAt: record.state.updatedAt ?? record.updatedAt ?? now,
    startedAt: record.state.startedAt ?? now,
  };

  return {
    runId: record.runId,
    saveSchemaVersion: record.saveSchemaVersion ?? SAVE_SCHEMA_VERSION,
    packId: record.packId,
    packVersion: record.packVersion ?? pack.packVersion,
    packSha256: record.packSha256 ?? '',
    frozenPackSnapshot: pack,
    state,
    updatedAt: record.updatedAt ?? state.updatedAt,
  };
}

export function normalizeCompletedDossierRecord(
  record: Partial<CompletedDossierRecord> &
    Pick<CompletedDossierRecord, 'id' | 'packId' | 'packTitle'>,
): CompletedDossierRecord {
  return {
    id: record.id,
    saveSchemaVersion: record.saveSchemaVersion ?? SAVE_SCHEMA_VERSION,
    packId: record.packId,
    packTitle: record.packTitle,
    packVersion: record.packVersion ?? '1.0.0',
    completedAt: record.completedAt ?? new Date().toISOString(),
    finalNetWorth: record.finalNetWorth ?? 0,
    finalIndexValue: record.finalIndexValue ?? 0,
    beatIndexPct: record.beatIndexPct ?? 0,
    totalDividends: record.totalDividends ?? 0,
    currencySymbol: record.currencySymbol ?? '£',
    conceptsUnlocked: Array.isArray(record.conceptsUnlocked)
      ? record.conceptsUnlocked
      : [],
  };
}

export async function seedBuiltinPacks(
  database: BullAndBearDB = db,
): Promise<InstalledPackRecord> {
  const rawJson = JSON.stringify(ch01BasicsRaw);
  const validated = await validatePackString(rawJson);
  if (!validated.ok) {
    throw new Error(`Built-in Chapter 1 pack failed validation: ${validated.error}`);
  }

  const existing = await database.installedPacks.get(validated.data.pack.packId);
  if (
    existing &&
    existing.source === 'builtin' &&
    existing.sha256 === validated.data.sha256
  ) {
    return existing;
  }

  const record: InstalledPackRecord = {
    packId: validated.data.pack.packId,
    packVersion: validated.data.pack.packVersion,
    schemaVersion: validated.data.pack.schemaVersion,
    sha256: validated.data.sha256,
    source: 'builtin',
    installedAt: new Date().toISOString(),
    pack: deepClone(validated.data.pack),
  };

  await database.installedPacks.put(record);
  return record;
}

export type InstallPackOutcome =
  | {
      ok: true;
      record: InstalledPackRecord;
      status: 'installed' | 'updated' | 'duplicate';
    }
  | { ok: false; error: string };

export async function installPackRecord(
  pack: ChapterPack,
  sha256: string,
  source: PackSource,
  sourceUrl?: string,
  database: BullAndBearDB = db,
): Promise<InstallPackOutcome> {
  const existing = await database.installedPacks.get(pack.packId);

  if (
    source !== 'builtin' &&
    (existing?.source === 'builtin' || BUILTIN_PACK_IDS.has(pack.packId))
  ) {
    return {
      ok: false,
      error: `Cannot overwrite built-in chapter pack "${pack.packId}". Give your custom pack a unique packId.`,
    };
  }

  if (existing && existing.sha256 === sha256) {
    return { ok: true, record: existing, status: 'duplicate' };
  }

  const record: InstalledPackRecord = {
    packId: pack.packId,
    packVersion: pack.packVersion,
    schemaVersion: pack.schemaVersion,
    sha256,
    source,
    sourceUrl: source === 'url' ? sourceUrl : undefined,
    installedAt: new Date().toISOString(),
    pack: deepClone(pack),
  };

  // Updating installedPacks intentionally never modifies activeRuns.
  await database.installedPacks.put(record);
  return { ok: true, record, status: existing ? 'updated' : 'installed' };
}

export async function deleteInstalledPack(
  packId: string,
  database: BullAndBearDB = db,
): Promise<boolean> {
  const existing = await database.installedPacks.get(packId);
  if (
    !existing ||
    existing.source === 'builtin' ||
    BUILTIN_PACK_IDS.has(packId)
  ) {
    return false;
  }

  await database.transaction(
    'rw',
    database.installedPacks,
    database.activeRuns,
    database.completedDossier,
    async () => {
      await database.installedPacks.delete(packId);
      await database.activeRuns.where('packId').equals(packId).delete();
      await database.completedDossier.where('packId').equals(packId).delete();
    },
  );

  return true;
}

export async function wipeAllUserData(
  database: BullAndBearDB = db,
): Promise<void> {
  await database.transaction(
    'rw',
    database.installedPacks,
    database.activeRuns,
    database.completedDossier,
    async () => {
      await database.activeRuns.clear();
      await database.completedDossier.clear();

      const allPacks = await database.installedPacks.toArray();
      const customPackIds = allPacks
        .filter(
          (record) =>
            record.source !== 'builtin' && !BUILTIN_PACK_IDS.has(record.packId),
        )
        .map((record) => record.packId);
      if (customPackIds.length > 0) {
        await database.installedPacks.bulkDelete(customPackIds);
      }
    },
  );

  await seedBuiltinPacks(database);
}

export async function listInstalledPacks(
  database: BullAndBearDB = db,
): Promise<InstalledPackRecord[]> {
  const rows = await database.installedPacks.toArray();
  return rows.sort((a, b) => {
    const numA = a.pack.chapterNumber ?? 999;
    const numB = b.pack.chapterNumber ?? 999;
    if (numA !== numB) return numA - numB;
    return a.pack.title.localeCompare(b.pack.title);
  });
}

export async function startNewChapterRun(
  packId: string,
  database: BullAndBearDB = db,
): Promise<ActiveRunRecord> {
  const installed = await database.installedPacks.get(packId);
  if (!installed) {
    throw new Error(`Chapter pack "${packId}" is not installed.`);
  }

  const now = new Date().toISOString();
  const runId = generateId('run');
  // Deep-clone frozen pack snapshot so future pack updates never mutate this run
  const frozenPackSnapshot = deepClone(installed.pack);
  const state = createInitialRunState(frozenPackSnapshot, runId, now);

  const runRecord: ActiveRunRecord = {
    runId,
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    packId: installed.packId,
    packVersion: installed.packVersion,
    packSha256: installed.sha256,
    frozenPackSnapshot,
    state,
    updatedAt: now,
  };

  await database.activeRuns.put(runRecord);
  return runRecord;
}

export async function saveActiveRunState(
  runId: string,
  nextState: GameRunState,
  database: BullAndBearDB = db,
): Promise<ActiveRunRecord> {
  const existing = await database.activeRuns.get(runId);
  if (!existing) {
    throw new Error(`Active run "${runId}" not found.`);
  }

  const updated: ActiveRunRecord = {
    ...existing,
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    state: deepClone(nextState),
    updatedAt: nextState.updatedAt || new Date().toISOString(),
  };

  await database.activeRuns.put(updated);
  return updated;
}

export async function listActiveRuns(
  database: BullAndBearDB = db,
): Promise<ActiveRunRecord[]> {
  const rows = await database.activeRuns.toArray();
  return rows
    .map((r) => normalizeActiveRunRecord(r))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteActiveRun(
  runId: string,
  database: BullAndBearDB = db,
): Promise<void> {
  await database.activeRuns.delete(runId);
}

export async function recordCompletedRun(
  run: ActiveRunRecord,
  database: BullAndBearDB = db,
): Promise<CompletedDossierRecord> {
  const summary = getPortfolioSummary(run.state);
  const completedAt = new Date().toISOString();

  let savedRecord!: CompletedDossierRecord;

  await database.transaction(
    'rw',
    database.completedDossier,
    database.activeRuns,
    async () => {
      const existingEntries = await database.completedDossier
        .where('packId')
        .equals(run.packId)
        .toArray();

      const existingBest = existingEntries.reduce<CompletedDossierRecord | null>(
        (best, item) =>
          !best || item.beatIndexPct > best.beatIndexPct ? item : best,
        null,
      );

      if (existingBest && summary.beatIndexPct <= existingBest.beatIndexPct) {
        // Preserve player's best Beat vs Index high score; merge any newly unlocked concepts
        const mergedConcepts = Array.from(
          new Set([
            ...existingBest.conceptsUnlocked,
            ...run.frozenPackSnapshot.conceptsUnlocked,
          ]),
        );
        savedRecord = normalizeCompletedDossierRecord({
          ...existingBest,
          saveSchemaVersion: SAVE_SCHEMA_VERSION,
          conceptsUnlocked: mergedConcepts,
        });
        await database.completedDossier.put(savedRecord);
      } else {
        savedRecord = {
          id: existingBest?.id ?? generateId('dossier'),
          saveSchemaVersion: SAVE_SCHEMA_VERSION,
          packId: run.packId,
          packTitle: run.frozenPackSnapshot.title,
          packVersion: run.packVersion,
          completedAt,
          finalNetWorth: summary.totalValue,
          finalIndexValue: summary.indexBenchmarkValue,
          beatIndexPct: summary.beatIndexPct,
          totalDividends: run.state.totalDividendsCollected,
          currencySymbol: run.state.currencySymbol,
          conceptsUnlocked: Array.from(
            new Set([
              ...(existingBest?.conceptsUnlocked ?? []),
              ...run.frozenPackSnapshot.conceptsUnlocked,
            ]),
          ),
        };
        await database.completedDossier.put(savedRecord);
      }

      await database.activeRuns.delete(run.runId);
    },
  );

  return savedRecord;
}

export async function listCompletedDossier(
  database: BullAndBearDB = db,
): Promise<CompletedDossierRecord[]> {
  const rows = await database.completedDossier.toArray();
  return rows
    .map((r) => normalizeCompletedDossierRecord(r))
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

const ExportedProgressSchema = z
  .object({
    exportSchemaVersion: z.literal(EXPORT_SCHEMA_VERSION),
    app: z.literal('Bull & Bear'),
    exportedAt: z.string(),
    activeRuns: z
      .array(
        z
          .object({
            runId: z.string().min(1).max(120),
            saveSchemaVersion: z.number().int().min(1).optional(),
            packId: z.string().min(1).max(64),
            packVersion: z.string().min(1).max(32),
            packSha256: z.string().max(128).optional(),
            frozenPackSnapshot: ChapterPackSchema,
            state: z
              .object({
                runId: z.string().min(1),
                packId: z.string().min(1),
                status: z.enum(['in_progress', 'completed']),
                currentQuarter: z.number().int().min(0),
                totalQuarters: z.number().int().min(4).max(40),
                cash: z.number().finite(),
                holdings: z.record(z.number().finite()),
                prices: z.record(z.number().finite()),
                indexBenchmark: z.object({
                  holdings: z.record(z.number().finite()),
                  cash: z.number().finite(),
                }),
              })
              .passthrough(),
            updatedAt: z.string().optional(),
          })
          .strip(),
      )
      .max(50)
      .default([]),
    completedDossier: z
      .array(
        z
          .object({
            id: z.string().min(1).max(120),
            saveSchemaVersion: z.number().int().min(1).optional(),
            packId: z.string().min(1).max(64),
            packTitle: z.string().min(1).max(120),
            packVersion: z.string().min(1).max(32).optional(),
            completedAt: z.string().optional(),
            finalNetWorth: z.number().finite().optional(),
            finalIndexValue: z.number().finite().optional(),
            beatIndexPct: z.number().finite().optional(),
            totalDividends: z.number().finite().optional(),
            currencySymbol: z.string().max(4).optional(),
            conceptsUnlocked: z.array(z.string().max(64)).max(12).optional(),
          })
          .strip(),
      )
      .max(200)
      .default([]),
  })
  .strip();

export async function exportProgressJson(
  database: BullAndBearDB = db,
): Promise<string> {
  const [activeRuns, completedDossier] = await Promise.all([
    listActiveRuns(database),
    listCompletedDossier(database),
  ]);

  const payload = {
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    app: 'Bull & Bear' as const,
    exportedAt: new Date().toISOString(),
    activeRuns,
    completedDossier,
  };

  return JSON.stringify(payload, null, 2);
}

export async function importProgressJson(
  rawJson: string,
  database: BullAndBearDB = db,
): Promise<
  | { ok: true; activeRunsImported: number; dossierImported: number }
  | { ok: false; error: string }
> {
  const bytes = new TextEncoder().encode(rawJson);
  if (bytes.byteLength > 2 * 1024 * 1024) {
    return { ok: false, error: 'Backup file is too large (max 2 MB).' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  const parsed = ExportedProgressSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        'Backup file does not match the Bull & Bear progress backup format.',
    };
  }

  const normalizedRuns = parsed.data.activeRuns.map((run) =>
    normalizeActiveRunRecord({
      ...run,
      state: run.state as unknown as GameRunState,
    }),
  );
  const normalizedDossier = parsed.data.completedDossier.map((entry) =>
    normalizeCompletedDossierRecord(entry),
  );

  await database.transaction(
    'rw',
    database.activeRuns,
    database.completedDossier,
    async () => {
      if (normalizedRuns.length > 0) {
        await database.activeRuns.bulkPut(normalizedRuns);
      }
      if (normalizedDossier.length > 0) {
        await database.completedDossier.bulkPut(normalizedDossier);
      }
    },
  );

  return {
    ok: true,
    activeRunsImported: normalizedRuns.length,
    dossierImported: normalizedDossier.length,
  };
}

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
  roundMoney,
  roundPct,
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

export interface DossierRunSnapshot {
  completedAt: string;
  finalNetWorth: number;
  finalIndexValue: number;
  beatIndexPct: number;
  totalDividends: number;
  maxDrawdownPct: number;
  indexMaxDrawdownPct: number;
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
  maxDrawdownPct: number;
  indexMaxDrawdownPct: number;
  runCount: number;
  firstRun?: DossierRunSnapshot;
  bestReplay?: DossierRunSnapshot;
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
  const reconstructedPriceHistory: Record<string, number[]> = {};
  const reconstructedAvgCostBasis: Record<string, number> = {};
  const replayHoldings: Record<string, number> = {};
  for (const company of pack.companies) {
    defaultLastChangePct[company.id] = null;
    defaultDividends[company.id] = company.quarterlyDividend;
    defaultPeRatios[company.id] = company.initialPE;
    reconstructedPriceHistory[company.id] = [roundMoney(company.initialPrice)];
    reconstructedAvgCostBasis[company.id] = 0;
    replayHoldings[company.id] = 0;
  }

  const quarterCard =
    record.state.currentQuarter >= 1
      ? pack.deck[record.state.currentQuarter - 1]
      : undefined;

  const startingCash =
    typeof record.state.startingCash === 'number'
      ? record.state.startingCash
      : pack.rules.startingCash;

  const recapHistory = Array.isArray(record.state.recapHistory)
    ? record.state.recapHistory.map((r) => ({
        ...r,
        cashInterestCollected:
          typeof r.cashInterestCollected === 'number'
            ? r.cashInterestCollected
            : 0,
        totalFeesPaid:
          typeof r.totalFeesPaid === 'number' ? r.totalFeesPaid : 0,
      }))
    : [];

  let computedPeakPortfolio = startingCash;
  let computedMaxDrawdown = 0;
  let computedPeakIndex = startingCash;
  let computedIndexMaxDrawdown = 0;
  for (const r of recapHistory) {
    for (const order of r.executedOrders ?? []) {
      const prevShares = replayHoldings[order.companyId] ?? 0;
      const prevAvg = reconstructedAvgCostBasis[order.companyId] ?? 0;
      if (order.side === 'buy') {
        const nextShares = prevShares + order.quantity;
        replayHoldings[order.companyId] = nextShares;
        reconstructedAvgCostBasis[order.companyId] =
          nextShares > 0
            ? roundMoney(
                (prevShares * prevAvg + order.totalAmount) / nextShares,
              )
            : 0;
      } else {
        const nextShares = Math.max(0, prevShares - order.quantity);
        replayHoldings[order.companyId] = nextShares;
        if (nextShares <= 0) {
          reconstructedAvgCostBasis[order.companyId] = 0;
        }
      }
    }
    const moverByCompany = new Map(
      (r.companyMovers ?? []).map((m) => [m.companyId, m]),
    );
    for (const company of pack.companies) {
      const mover = moverByCompany.get(company.id);
      const history = reconstructedPriceHistory[company.id]!;
      const lastKnown = history[history.length - 1] ?? company.initialPrice;
      history.push(mover ? roundMoney(mover.newPrice) : lastKnown);
    }

    computedPeakPortfolio = Math.max(
      computedPeakPortfolio,
      r.portfolioValueAfter,
    );
    if (computedPeakPortfolio > 0) {
      const dd = roundPct(
        ((r.portfolioValueAfter - computedPeakPortfolio) /
          computedPeakPortfolio) *
          100,
      );
      computedMaxDrawdown = Math.min(computedMaxDrawdown, dd);
    }
    computedPeakIndex = Math.max(computedPeakIndex, r.indexValueAfter);
    if (computedPeakIndex > 0) {
      const idxDd = roundPct(
        ((r.indexValueAfter - computedPeakIndex) / computedPeakIndex) * 100,
      );
      computedIndexMaxDrawdown = Math.min(computedIndexMaxDrawdown, idxDd);
    }
  }

  const state: GameRunState = {
    ...record.state,
    startingCash,
    buyFeeBps:
      typeof record.state.buyFeeBps === 'number'
        ? record.state.buyFeeBps
        : pack.rules.buyFeeBps ?? 0,
    sellFeeBps:
      typeof record.state.sellFeeBps === 'number'
        ? record.state.sellFeeBps
        : pack.rules.sellFeeBps ?? 0,
    payCashInterest:
      typeof record.state.payCashInterest === 'boolean'
        ? record.state.payCashInterest
        : pack.rules.payCashInterest ?? false,
    avgCostBasis: record.state.avgCostBasis ?? reconstructedAvgCostBasis,
    priceHistory: record.state.priceHistory ?? reconstructedPriceHistory,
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
    recapHistory,
    totalDividendsCollected:
      typeof record.state.totalDividendsCollected === 'number'
        ? record.state.totalDividendsCollected
        : 0,
    totalCashInterestCollected:
      typeof record.state.totalCashInterestCollected === 'number'
        ? record.state.totalCashInterestCollected
        : 0,
    totalFeesPaid:
      typeof record.state.totalFeesPaid === 'number'
        ? record.state.totalFeesPaid
        : 0,
    peakPortfolioValue:
      typeof record.state.peakPortfolioValue === 'number'
        ? record.state.peakPortfolioValue
        : computedPeakPortfolio,
    maxDrawdownPct:
      typeof record.state.maxDrawdownPct === 'number'
        ? record.state.maxDrawdownPct
        : computedMaxDrawdown,
    peakIndexValue:
      typeof record.state.peakIndexValue === 'number'
        ? record.state.peakIndexValue
        : computedPeakIndex,
    indexMaxDrawdownPct:
      typeof record.state.indexMaxDrawdownPct === 'number'
        ? record.state.indexMaxDrawdownPct
        : computedIndexMaxDrawdown,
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
  const completedAt = record.completedAt ?? new Date().toISOString();
  const finalNetWorth = record.finalNetWorth ?? 0;
  const finalIndexValue = record.finalIndexValue ?? 0;
  const beatIndexPct = record.beatIndexPct ?? 0;
  const totalDividends = record.totalDividends ?? 0;
  const maxDrawdownPct =
    typeof record.maxDrawdownPct === 'number' ? record.maxDrawdownPct : 0;
  const indexMaxDrawdownPct =
    typeof record.indexMaxDrawdownPct === 'number'
      ? record.indexMaxDrawdownPct
      : 0;
  const runCount =
    typeof record.runCount === 'number' && record.runCount >= 1
      ? Math.floor(record.runCount)
      : record.bestReplay
        ? 2
        : 1;

  const firstRun: DossierRunSnapshot = record.firstRun
    ? {
        completedAt: record.firstRun.completedAt ?? completedAt,
        finalNetWorth: record.firstRun.finalNetWorth ?? finalNetWorth,
        finalIndexValue: record.firstRun.finalIndexValue ?? finalIndexValue,
        beatIndexPct: record.firstRun.beatIndexPct ?? beatIndexPct,
        totalDividends: record.firstRun.totalDividends ?? totalDividends,
        maxDrawdownPct:
          typeof record.firstRun.maxDrawdownPct === 'number'
            ? record.firstRun.maxDrawdownPct
            : 0,
        indexMaxDrawdownPct:
          typeof record.firstRun.indexMaxDrawdownPct === 'number'
            ? record.firstRun.indexMaxDrawdownPct
            : 0,
      }
    : {
        completedAt,
        finalNetWorth,
        finalIndexValue,
        beatIndexPct,
        totalDividends,
        maxDrawdownPct,
        indexMaxDrawdownPct,
      };

  const bestReplay: DossierRunSnapshot | undefined = record.bestReplay
    ? {
        completedAt: record.bestReplay.completedAt ?? completedAt,
        finalNetWorth: record.bestReplay.finalNetWorth ?? 0,
        finalIndexValue: record.bestReplay.finalIndexValue ?? 0,
        beatIndexPct: record.bestReplay.beatIndexPct ?? 0,
        totalDividends: record.bestReplay.totalDividends ?? 0,
        maxDrawdownPct:
          typeof record.bestReplay.maxDrawdownPct === 'number'
            ? record.bestReplay.maxDrawdownPct
            : 0,
        indexMaxDrawdownPct:
          typeof record.bestReplay.indexMaxDrawdownPct === 'number'
            ? record.bestReplay.indexMaxDrawdownPct
            : 0,
      }
    : undefined;

  return {
    id: record.id,
    saveSchemaVersion: record.saveSchemaVersion ?? SAVE_SCHEMA_VERSION,
    packId: record.packId,
    packTitle: record.packTitle,
    packVersion: record.packVersion ?? '1.0.0',
    completedAt,
    finalNetWorth,
    finalIndexValue,
    beatIndexPct,
    totalDividends,
    maxDrawdownPct,
    indexMaxDrawdownPct,
    runCount,
    firstRun,
    bestReplay,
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

  const currentSnapshot: DossierRunSnapshot = {
    completedAt,
    finalNetWorth: summary.totalValue,
    finalIndexValue: summary.indexBenchmarkValue,
    beatIndexPct: summary.beatIndexPct,
    totalDividends: run.state.totalDividendsCollected,
    maxDrawdownPct: summary.maxDrawdownPct,
    indexMaxDrawdownPct: summary.indexMaxDrawdownPct,
  };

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

      const existingBestRaw = existingEntries.reduce<CompletedDossierRecord | null>(
        (best, item) =>
          !best || item.beatIndexPct > best.beatIndexPct ? item : best,
        null,
      );
      const existingBest = existingBestRaw
        ? normalizeCompletedDossierRecord(existingBestRaw)
        : null;

      if (!existingBest) {
        // First completion for this chapter: lock in blind First Run
        savedRecord = {
          id: generateId('dossier'),
          saveSchemaVersion: SAVE_SCHEMA_VERSION,
          packId: run.packId,
          packTitle: run.frozenPackSnapshot.title,
          packVersion: run.packVersion,
          completedAt,
          finalNetWorth: currentSnapshot.finalNetWorth,
          finalIndexValue: currentSnapshot.finalIndexValue,
          beatIndexPct: currentSnapshot.beatIndexPct,
          totalDividends: currentSnapshot.totalDividends,
          maxDrawdownPct: currentSnapshot.maxDrawdownPct,
          indexMaxDrawdownPct: currentSnapshot.indexMaxDrawdownPct,
          runCount: 1,
          firstRun: currentSnapshot,
          bestReplay: undefined,
          currencySymbol: run.state.currencySymbol,
          conceptsUnlocked: Array.from(
            new Set(run.frozenPackSnapshot.conceptsUnlocked),
          ),
        };
        await database.completedDossier.put(savedRecord);
      } else {
        // Replay completion: preserve immutable firstRun, update bestReplay & overall best independently
        const mergedConcepts = Array.from(
          new Set([
            ...existingBest.conceptsUnlocked,
            ...run.frozenPackSnapshot.conceptsUnlocked,
          ]),
        );
        const nextBestReplay =
          !existingBest.bestReplay ||
          currentSnapshot.beatIndexPct > existingBest.bestReplay.beatIndexPct
            ? currentSnapshot
            : existingBest.bestReplay;
        const isNewOverallBest =
          currentSnapshot.beatIndexPct > existingBest.beatIndexPct;

        savedRecord = {
          ...existingBest,
          saveSchemaVersion: SAVE_SCHEMA_VERSION,
          packTitle: isNewOverallBest
            ? run.frozenPackSnapshot.title
            : existingBest.packTitle,
          packVersion: isNewOverallBest
            ? run.packVersion
            : existingBest.packVersion,
          completedAt: isNewOverallBest
            ? completedAt
            : existingBest.completedAt,
          finalNetWorth: isNewOverallBest
            ? currentSnapshot.finalNetWorth
            : existingBest.finalNetWorth,
          finalIndexValue: isNewOverallBest
            ? currentSnapshot.finalIndexValue
            : existingBest.finalIndexValue,
          beatIndexPct: isNewOverallBest
            ? currentSnapshot.beatIndexPct
            : existingBest.beatIndexPct,
          totalDividends: isNewOverallBest
            ? currentSnapshot.totalDividends
            : existingBest.totalDividends,
          maxDrawdownPct: isNewOverallBest
            ? currentSnapshot.maxDrawdownPct
            : existingBest.maxDrawdownPct,
          indexMaxDrawdownPct: isNewOverallBest
            ? currentSnapshot.indexMaxDrawdownPct
            : existingBest.indexMaxDrawdownPct,
          runCount: existingBest.runCount + 1,
          firstRun: existingBest.firstRun,
          bestReplay: nextBestReplay,
          conceptsUnlocked: mergedConcepts,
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

const DossierRunSnapshotSchema = z
  .object({
    completedAt: z.string().optional(),
    finalNetWorth: z.number().finite().optional(),
    finalIndexValue: z.number().finite().optional(),
    beatIndexPct: z.number().finite().optional(),
    totalDividends: z.number().finite().optional(),
    maxDrawdownPct: z.number().finite().optional(),
    indexMaxDrawdownPct: z.number().finite().optional(),
  })
  .strip();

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
            maxDrawdownPct: z.number().finite().optional(),
            indexMaxDrawdownPct: z.number().finite().optional(),
            runCount: z.number().int().min(1).optional(),
            firstRun: DossierRunSnapshotSchema.optional(),
            bestReplay: DossierRunSnapshotSchema.optional(),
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
    normalizeCompletedDossierRecord(
      entry as Partial<CompletedDossierRecord> &
        Pick<CompletedDossierRecord, 'id' | 'packId' | 'packTitle'>,
    ),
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

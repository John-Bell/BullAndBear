import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ch01Basics from '../packs/ch01-basics.json';
import { ChapterPackSchema } from '../domain/schema';
import {
  resolveQuarter,
  setQueuedOrder,
  type GameRunState,
} from '../domain/engine';
import {
  BullAndBearDB,
  SAVE_SCHEMA_VERSION,
  deleteInstalledPack,
  exportProgressJson,
  importProgressJson,
  installPackRecord,
  listActiveRuns,
  listCompletedDossier,
  recordCompletedRun,
  saveActiveRunState,
  seedBuiltinPacks,
  startNewChapterRun,
  wipeAllUserData,
  type ActiveRunRecord,
  type CompletedDossierRecord,
} from './db';

let testDb: BullAndBearDB;

beforeEach(async () => {
  const uniqueName = `BullAndBearTest_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  testDb = new BullAndBearDB(uniqueName);
  await testDb.open();
});

afterEach(async () => {
  await testDb.delete();
});

describe('Dexie storage & run snapshot isolation', () => {
  it('seeds built-in Chapter 1 and isolates active runs from subsequent pack updates', async () => {
    const seeded = await seedBuiltinPacks(testDb);
    expect(seeded.packId).toBe('ch01-basics');
    expect(seeded.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Install a custom pack v1.0.0
    const customV1 = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'custom-scenario',
      packVersion: '1.0.0',
      title: 'Custom Scenario V1',
      uiUnlocks: {
        showMarketMood: false,
        showPE: false,
        showMacroDials: false,
      },
    });
    await installPackRecord(
      customV1,
      'a'.repeat(64),
      'file',
      undefined,
      testDb,
    );

    // Player starts a run on Custom Scenario V1
    const firstCompany = customV1.companies[0]!;
    const startedRun = await startNewChapterRun('custom-scenario', testDb);
    expect(startedRun.frozenPackSnapshot.title).toBe('Custom Scenario V1');
    expect(startedRun.frozenPackSnapshot.packVersion).toBe('1.0.0');
    expect(startedRun.frozenPackSnapshot.companies[0]!.name).toBe(
      firstCompany.name,
    );

    // Queue a buy and resolve Q1
    const queued = setQueuedOrder(startedRun.state, {
      companyId: firstCompany.id,
      side: 'buy',
      quantity: 1,
    });
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;

    const q1 = resolveQuarter(queued.value, startedRun.frozenPackSnapshot);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    await saveActiveRunState(startedRun.runId, q1.value.state, testDb);

    // Overwrite custom-scenario in installedPacks with breaking v2.0.0 changes
    const customV2Raw = JSON.parse(JSON.stringify(ch01Basics));
    customV2Raw.packId = 'custom-scenario';
    customV2Raw.packVersion = '2.0.0';
    customV2Raw.title = 'Custom Scenario V2 (Rewritten)';
    customV2Raw.uiUnlocks = {
      showMarketMood: true,
      showPE: true,
      showMacroDials: true,
    };
    customV2Raw.companies[0].name = 'Renamed Completely Plc';
    customV2Raw.companies[0].initialPrice = 999;

    const customV2 = ChapterPackSchema.parse(customV2Raw);
    const updateRes = await installPackRecord(
      customV2,
      'b'.repeat(64),
      'url',
      'https://packs.example.com/custom-v2.json',
      testDb,
    );
    expect(updateRes.ok).toBe(true);
    if (updateRes.ok) {
      expect(updateRes.status).toBe('updated');
    }

    // Active run STILL has the frozen v1.0.0 pack snapshot untouched
    const runsAfterUpdate = await listActiveRuns(testDb);
    expect(runsAfterUpdate).toHaveLength(1);
    const activeAfterUpdate = runsAfterUpdate[0]!;
    expect(activeAfterUpdate.packVersion).toBe('1.0.0');
    expect(activeAfterUpdate.packSha256).toBe('a'.repeat(64));
    expect(activeAfterUpdate.frozenPackSnapshot.title).toBe(
      'Custom Scenario V1',
    );
    expect(activeAfterUpdate.frozenPackSnapshot.uiUnlocks.showPE).toBe(false);
    expect(activeAfterUpdate.frozenPackSnapshot.companies[0]!.name).toBe(
      firstCompany.name,
    );
    expect(activeAfterUpdate.state.currentQuarter).toBe(1);

    // Active run can still resolve Q2 using its frozen v1.0.0 pack snapshot
    const q2 = resolveQuarter(
      activeAfterUpdate.state,
      activeAfterUpdate.frozenPackSnapshot,
    );
    expect(q2.ok).toBe(true);
    if (q2.ok) {
      expect(q2.value.state.currentQuarter).toBe(2);
    }

    // Deleting the custom pack removes both the pack and its associated saved runs
    const deleted = await deleteInstalledPack('custom-scenario', testDb);
    expect(deleted).toBe(true);
    expect(await testDb.installedPacks.get('custom-scenario')).toBeUndefined();
    expect(await listActiveRuns(testDb)).toHaveLength(0);
    // Built-in Chapter 1 remains intact
    expect(await testDb.installedPacks.get('ch01-basics')).toBeDefined();
  });

  it('exports and imports progress JSON cleanly into a fresh database', async () => {
    await seedBuiltinPacks(testDb);
    const run1 = await startNewChapterRun('ch01-basics', testDb);
    const run2 = await startNewChapterRun('ch01-basics', testDb);

    await recordCompletedRun(run2, testDb);

    const backupJson = await exportProgressJson(testDb);

    const freshDb = new BullAndBearDB(`BullAndBearRestore_${Date.now()}`);
    await freshDb.open();
    try {
      const importResult = await importProgressJson(backupJson, freshDb);
      expect(importResult.ok).toBe(true);
      if (!importResult.ok) return;

      expect(importResult.activeRunsImported).toBe(1);
      expect(importResult.dossierImported).toBe(1);

      const restoredRuns = await listActiveRuns(freshDb);
      const restoredDossier = await listCompletedDossier(freshDb);
      expect(restoredRuns).toHaveLength(1);
      expect(restoredRuns[0]!.runId).toBe(run1.runId);
      expect(restoredDossier).toHaveLength(1);
      expect(restoredDossier[0]!.packId).toBe('ch01-basics');
    } finally {
      await freshDb.delete();
    }
  });

  it('atomic progress import: malformed or invalid backup JSON fails before mutating existing activeRuns or completedDossier', async () => {
    await seedBuiltinPacks(testDb);
    const activeRun = await startNewChapterRun('ch01-basics', testDb);
    const completedRun = await startNewChapterRun('ch01-basics', testDb);
    await recordCompletedRun(completedRun, testDb);

    const beforeRuns = await listActiveRuns(testDb);
    const beforeDossier = await listCompletedDossier(testDb);
    expect(beforeRuns).toHaveLength(1);
    expect(beforeDossier).toHaveLength(1);

    // 1. Malformed JSON syntax
    const malformed = await importProgressJson('{ broken json', testDb);
    expect(malformed.ok).toBe(false);

    // 2. Wrong app / schema version
    const wrongApp = await importProgressJson(
      JSON.stringify({ exportSchemaVersion: 1, app: 'OtherApp', exportedAt: '2026-01-01' }),
      testDb,
    );
    expect(wrongApp.ok).toBe(false);

    // 3. Valid envelope but corrupted activeRun state payload
    const corruptedState = await importProgressJson(
      JSON.stringify({
        exportSchemaVersion: 1,
        app: 'Bull & Bear',
        exportedAt: '2026-01-01T00:00:00Z',
        activeRuns: [
          {
            runId: 'corrupt-run',
            packId: 'ch01-basics',
            packVersion: '1.0.0',
            frozenPackSnapshot: ch01Basics,
            state: { cash: 'not-a-number' },
          },
        ],
        completedDossier: [],
      }),
      testDb,
    );
    expect(corruptedState.ok).toBe(false);

    // Existing database records are completely untouched
    const afterRuns = await listActiveRuns(testDb);
    const afterDossier = await listCompletedDossier(testDb);
    expect(afterRuns).toHaveLength(1);
    expect(afterRuns[0]!.runId).toBe(activeRun.runId);
    expect(afterDossier).toHaveLength(1);
    expect(afterDossier[0]!.id).toBe(beforeDossier[0]!.id);
  });

  it('additive save normalization: hydrates older partial save records with safe defaults without throwing', async () => {
    const ch01 = ChapterPackSchema.parse(ch01Basics);
    const firstCompany = ch01.companies[0]!;
    const initialPrices = Object.fromEntries(
      ch01.companies.map((c) => [c.id, c.initialPrice]),
    );

    // Simulated older save record missing newer optional fields
    const legacyRun = {
      runId: 'legacy-run-1',
      packId: 'ch01-basics',
      frozenPackSnapshot: ch01,
      state: {
        runId: 'legacy-run-1',
        packId: 'ch01-basics',
        packVersion: ch01.packVersion,
        status: 'in_progress',
        currentQuarter: 1,
        totalQuarters: ch01.rules.totalQuarters,
        cash: ch01.rules.startingCash,
        holdings: { [firstCompany.id]: 0 },
        prices: initialPrices,
        indexBenchmark: {
          holdings: {
            [firstCompany.id]:
              ch01.rules.startingCash / firstCompany.initialPrice,
          },
          cash: 0,
        },
      } as unknown as GameRunState,
    } as unknown as ActiveRunRecord;

    const legacyDossier = {
      id: 'legacy-dossier-1',
      packId: 'ch01-basics',
      packTitle: ch01.title,
    } as unknown as CompletedDossierRecord;

    await testDb.activeRuns.put(legacyRun);
    await testDb.completedDossier.put(legacyDossier);

    const runs = await listActiveRuns(testDb);
    expect(runs).toHaveLength(1);
    const hydratedRun = runs[0]!;
    expect(hydratedRun.saveSchemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(hydratedRun.packVersion).toBe(ch01.packVersion);
    expect(hydratedRun.state.queuedOrders).toEqual([]);
    expect(hydratedRun.state.recapHistory).toEqual([]);
    expect(hydratedRun.state.totalDividendsCollected).toBe(0);
    expect(hydratedRun.state.currencySymbol).toBe(ch01.rules.currencySymbol);
    expect(hydratedRun.state.startingCash).toBe(ch01.rules.startingCash);
    expect(hydratedRun.state.dividends[firstCompany.id]).toBe(
      firstCompany.quarterlyDividend,
    );
    expect(hydratedRun.state.priceHistory[firstCompany.id]).toEqual([
      firstCompany.initialPrice,
    ]);
    expect(hydratedRun.state.avgCostBasis[firstCompany.id]).toBe(0);

    // Hydrated legacy run can continue playing and resolving quarters cleanly
    const resolved = resolveQuarter(
      hydratedRun.state,
      hydratedRun.frozenPackSnapshot,
    );
    expect(resolved.ok).toBe(true);

    const dossier = await listCompletedDossier(testDb);
    expect(dossier).toHaveLength(1);
    expect(dossier[0]!.saveSchemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(dossier[0]!.conceptsUnlocked).toEqual([]);
    expect(dossier[0]!.currencySymbol).toBe(ch01.rules.currencySymbol);
  });

  it('replay high-score preservation: finishing a replay with a lower score does not overwrite best Beat vs Index', async () => {
    await seedBuiltinPacks(testDb);

    // First completion: strong performance (+35% beat vs index)
    const runHigh = await startNewChapterRun('ch01-basics', testDb);
    runHigh.state = {
      ...runHigh.state,
      status: 'completed',
      startingCash: 10000,
      cash: 13500, // +35% portfolio return vs 0% index (10000) -> +35.0% beat
      indexBenchmark: { holdings: {}, cash: 10000 },
    };
    await saveActiveRunState(runHigh.runId, runHigh.state, testDb);
    const firstRecord = await recordCompletedRun(runHigh, testDb);
    expect(firstRecord.beatIndexPct).toBe(35);

    // Second replay: lower performance (-5% beat vs index)
    const runLow = await startNewChapterRun('ch01-basics', testDb);
    runLow.state = {
      ...runLow.state,
      status: 'completed',
      startingCash: 10000,
      cash: 9500, // -5% portfolio return vs 0% index -> -5.0% beat
      indexBenchmark: { holdings: {}, cash: 10000 },
    };
    await saveActiveRunState(runLow.runId, runLow.state, testDb);
    await recordCompletedRun(runLow, testDb);

    // Best Beat vs Index in completedDossier MUST remain +35.0%, not overwritten with -5.0%
    const dossierAfterLow = await listCompletedDossier(testDb);
    expect(dossierAfterLow).toHaveLength(1);
    expect(dossierAfterLow[0]!.beatIndexPct).toBe(35);
    expect(dossierAfterLow[0]!.finalNetWorth).toBe(13500);
    // Blind First Run remains locked at +35.0%, while Best Replay records -5.0%
    expect(dossierAfterLow[0]!.runCount).toBe(2);
    expect(dossierAfterLow[0]!.firstRun?.beatIndexPct).toBe(35);
    expect(dossierAfterLow[0]!.bestReplay?.beatIndexPct).toBe(-5);
    // Finished replay run was cleaned up from activeRuns
    expect(await listActiveRuns(testDb)).toHaveLength(0);

    // Third replay: new personal best (+45% beat vs index, -8.5% max drawdown) updates Best Replay & overall best,
    // while First Run remains permanently locked at +35%
    const runBest = await startNewChapterRun('ch01-basics', testDb);
    runBest.state = {
      ...runBest.state,
      status: 'completed',
      startingCash: 10000,
      cash: 14500,
      maxDrawdownPct: -8.5,
      indexMaxDrawdownPct: -3.2,
      indexBenchmark: { holdings: {}, cash: 10000 },
    };
    await saveActiveRunState(runBest.runId, runBest.state, testDb);
    await recordCompletedRun(runBest, testDb);

    const dossierAfterBest = await listCompletedDossier(testDb);
    expect(dossierAfterBest).toHaveLength(1);
    expect(dossierAfterBest[0]!.beatIndexPct).toBe(45);
    expect(dossierAfterBest[0]!.finalNetWorth).toBe(14500);
    expect(dossierAfterBest[0]!.maxDrawdownPct).toBe(-8.5);
    expect(dossierAfterBest[0]!.runCount).toBe(3);
    expect(dossierAfterBest[0]!.firstRun?.beatIndexPct).toBe(35);
    expect(dossierAfterBest[0]!.bestReplay?.beatIndexPct).toBe(45);
    expect(dossierAfterBest[0]!.bestReplay?.maxDrawdownPct).toBe(-8.5);
  });

  it('rejects custom pack imports that collide with built-in packIds', async () => {
    const seeded = await seedBuiltinPacks(testDb);

    const maliciousOverride = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'ch01-basics',
      packVersion: '9.9.9',
      title: 'Hijacked Chapter 1',
    });

    const fileAttempt = await installPackRecord(
      maliciousOverride,
      'c'.repeat(64),
      'file',
      undefined,
      testDb,
    );
    expect(fileAttempt.ok).toBe(false);
    if (!fileAttempt.ok) {
      expect(fileAttempt.error).toMatch(/built-in/i);
    }

    const urlAttempt = await installPackRecord(
      maliciousOverride,
      'd'.repeat(64),
      'url',
      'https://packs.example.com/hijack.json',
      testDb,
    );
    expect(urlAttempt.ok).toBe(false);

    // Built-in record remains untouched
    const stored = await testDb.installedPacks.get('ch01-basics');
    expect(stored?.sha256).toBe(seeded.sha256);
    expect(stored?.pack.title).toBe(seeded.pack.title);
    expect(stored?.source).toBe('builtin');
  });

  it('detects identical SHA-256 re-imports as duplicate without overwriting the installed record', async () => {
    const customPack = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'custom-dup-check',
      packVersion: '1.0.0',
      title: 'Duplicate Check Pack',
    });
    const hash = 'e'.repeat(64);

    const first = await installPackRecord(
      customPack,
      hash,
      'file',
      undefined,
      testDb,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.status).toBe('installed');

    const second = await installPackRecord(
      customPack,
      hash,
      'file',
      undefined,
      testDb,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.status).toBe('duplicate');
    expect(second.record.installedAt).toBe(first.record.installedAt);
  });

  it('deleteInstalledPack removes the pack, its active runs, and its dossier history while leaving other packs intact and blocking built-in deletion', async () => {
    await seedBuiltinPacks(testDb);

    const customA = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'custom-alpha',
      packVersion: '1.0.0',
      title: 'Custom Alpha',
    });
    const customB = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'custom-beta',
      packVersion: '1.0.0',
      title: 'Custom Beta',
    });
    await installPackRecord(customA, '1'.repeat(64), 'file', undefined, testDb);
    await installPackRecord(customB, '2'.repeat(64), 'file', undefined, testDb);

    const runBuiltin = await startNewChapterRun('ch01-basics', testDb);
    const runA = await startNewChapterRun('custom-alpha', testDb);
    const runB = await startNewChapterRun('custom-beta', testDb);

    // Also record a completed dossier entry for custom-alpha and ch01-basics
    const doneA = await startNewChapterRun('custom-alpha', testDb);
    await recordCompletedRun(doneA, testDb);
    const doneBuiltin = await startNewChapterRun('ch01-basics', testDb);
    await recordCompletedRun(doneBuiltin, testDb);

    // Built-in chapter cannot be deleted
    expect(await deleteInstalledPack('ch01-basics', testDb)).toBe(false);

    // Delete custom-alpha -> removes pack, its active run, and its dossier entry
    expect(await deleteInstalledPack('custom-alpha', testDb)).toBe(true);

    expect(await testDb.installedPacks.get('custom-alpha')).toBeUndefined();
    expect(await testDb.installedPacks.get('custom-beta')).toBeDefined();
    expect(await testDb.installedPacks.get('ch01-basics')).toBeDefined();

    const remainingRuns = await listActiveRuns(testDb);
    expect(remainingRuns.map((r) => r.runId).sort()).toEqual(
      [runBuiltin.runId, runB.runId].sort(),
    );
    expect(remainingRuns.some((r) => r.runId === runA.runId)).toBe(false);

    const remainingDossier = await listCompletedDossier(testDb);
    expect(remainingDossier.map((d) => d.packId)).toEqual(['ch01-basics']);
  });

  it('wipeAllUserData clears all saved runs, dossier history, and imported packs without corrupting built-in chapters', async () => {
    const seeded = await seedBuiltinPacks(testDb);

    const customPack = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'custom-wipe-test',
      packVersion: '1.0.0',
      title: 'Custom Wipe Test',
    });
    await installPackRecord(customPack, '3'.repeat(64), 'file', undefined, testDb);

    await startNewChapterRun('ch01-basics', testDb);
    await startNewChapterRun('custom-wipe-test', testDb);
    const completedRun = await startNewChapterRun('ch01-basics', testDb);
    await recordCompletedRun(completedRun, testDb);

    await wipeAllUserData(testDb);

    expect(await listActiveRuns(testDb)).toHaveLength(0);
    expect(await listCompletedDossier(testDb)).toHaveLength(0);

    const remainingPacks = await testDb.installedPacks.toArray();
    expect(remainingPacks).toHaveLength(1);
    expect(remainingPacks[0]!.packId).toBe('ch01-basics');
    expect(remainingPacks[0]!.source).toBe('builtin');
    expect(remainingPacks[0]!.sha256).toBe(seeded.sha256);

    // Built-in chapter remains cleanly playable after wipe
    const freshRun = await startNewChapterRun('ch01-basics', testDb);
    expect(freshRun.state.currentQuarter).toBe(0);
    expect(freshRun.frozenPackSnapshot.packId).toBe('ch01-basics');
  });
});

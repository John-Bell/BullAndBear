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
  it('seeds built-in Chapter 1 and isolates active runs from subsequent pack updates or deletions', async () => {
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
    const startedRun = await startNewChapterRun('custom-scenario', testDb);
    expect(startedRun.frozenPackSnapshot.title).toBe('Custom Scenario V1');
    expect(startedRun.frozenPackSnapshot.packVersion).toBe('1.0.0');
    expect(startedRun.frozenPackSnapshot.companies[0]!.name).toBe(
      'Albion Rail Co.',
    );

    // Queue a buy and resolve Q1
    const queued = setQueuedOrder(startedRun.state, {
      companyId: 'albion-rail',
      side: 'buy',
      quantity: 10,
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
      'Albion Rail Co.',
    );
    expect(activeAfterUpdate.state.currentQuarter).toBe(2);

    // Even deleting the custom pack from installedPacks leaves the active run intact & playable
    const deleted = await deleteInstalledPack('custom-scenario', testDb);
    expect(deleted).toBe(true);

    const runsAfterDelete = await listActiveRuns(testDb);
    expect(runsAfterDelete).toHaveLength(1);
    const q2 = resolveQuarter(
      runsAfterDelete[0]!.state,
      runsAfterDelete[0]!.frozenPackSnapshot,
    );
    expect(q2.ok).toBe(true);
    if (q2.ok) {
      expect(q2.value.state.currentQuarter).toBe(3);
    }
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

    // Simulated older save record missing newer optional fields
    const legacyRun = {
      runId: 'legacy-run-1',
      packId: 'ch01-basics',
      frozenPackSnapshot: ch01,
      state: {
        runId: 'legacy-run-1',
        packId: 'ch01-basics',
        packVersion: '1.0.0',
        status: 'in_progress',
        currentQuarter: 1,
        totalQuarters: 12,
        cash: 10000,
        holdings: { 'albion-rail': 0 },
        prices: {
          'albion-rail': 40,
          'thames-foods': 18,
          'severn-utilities': 25,
          'apex-micro': 52,
          'caledonia-energy': 32,
          'mayfair-retail': 22,
        },
        indexBenchmark: {
          holdings: { 'albion-rail': 250 },
          cash: 0,
        },
      } as unknown as GameRunState,
    } as unknown as ActiveRunRecord;

    const legacyDossier = {
      id: 'legacy-dossier-1',
      packId: 'ch01-basics',
      packTitle: 'The Basics — Dividends & Risk',
    } as unknown as CompletedDossierRecord;

    await testDb.activeRuns.put(legacyRun);
    await testDb.completedDossier.put(legacyDossier);

    const runs = await listActiveRuns(testDb);
    expect(runs).toHaveLength(1);
    const hydratedRun = runs[0]!;
    expect(hydratedRun.saveSchemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(hydratedRun.packVersion).toBe('1.0.0');
    expect(hydratedRun.state.queuedOrders).toEqual([]);
    expect(hydratedRun.state.recapHistory).toEqual([]);
    expect(hydratedRun.state.totalDividendsCollected).toBe(0);
    expect(hydratedRun.state.currencySymbol).toBe('£');
    expect(hydratedRun.state.startingCash).toBe(10000);
    expect(hydratedRun.state.dividends['albion-rail']).toBe(1.1);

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
    expect(dossier[0]!.currencySymbol).toBe('£');
  });

  it('replay high-score preservation: finishing a replay with a lower score does not overwrite best Beat vs Index', async () => {
    await seedBuiltinPacks(testDb);

    // First completion: strong performance (+20% beat vs index)
    const runHigh = await startNewChapterRun('ch01-basics', testDb);
    runHigh.state = {
      ...runHigh.state,
      status: 'completed',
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
    // Finished replay run was cleaned up from activeRuns
    expect(await listActiveRuns(testDb)).toHaveLength(0);

    // Third replay: new personal best (+45% beat vs index) DOES update the record
    const runBest = await startNewChapterRun('ch01-basics', testDb);
    runBest.state = {
      ...runBest.state,
      status: 'completed',
      cash: 14500,
      indexBenchmark: { holdings: {}, cash: 10000 },
    };
    await saveActiveRunState(runBest.runId, runBest.state, testDb);
    await recordCompletedRun(runBest, testDb);

    const dossierAfterBest = await listCompletedDossier(testDb);
    expect(dossierAfterBest).toHaveLength(1);
    expect(dossierAfterBest[0]!.beatIndexPct).toBe(45);
    expect(dossierAfterBest[0]!.finalNetWorth).toBe(14500);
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
});

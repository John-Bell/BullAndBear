import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import ch01Basics from '../packs/ch01-basics.json';
import { ChapterPackSchema } from '../domain/schema';
import { db } from '../storage/db';
import { useAppStore } from './useAppStore';

beforeEach(async () => {
  await db.installedPacks.clear();
  await db.activeRuns.clear();
  await db.completedDossier.clear();

  useAppStore.setState({
    isBootstrapping: true,
    isResolvingQuarter: false,
    bootError: null,
    screen: 'hub',
    installedPacks: [],
    activeRuns: [],
    completedDossier: [],
    currentRunId: null,
    latestRecap: null,
    tradeSheet: null,
    isImportModalOpen: false,
    isSettingsModalOpen: false,
    toastMessage: null,
  });
});

describe('useAppStore concurrency guards', () => {
  it('prevents rapid double-taps on endCurrentQuarter from advancing more than 1 quarter', async () => {
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().startChapter('ch01-basics');

    const initialRunId = useAppStore.getState().currentRunId;
    expect(initialRunId).toBeTruthy();
    expect(
      useAppStore
        .getState()
        .activeRuns.find((r) => r.runId === initialRunId)?.state.currentQuarter,
    ).toBe(0);

    // Fire 3 rapid concurrent calls simulating double/triple-taps before Dexie finishes writing
    await Promise.all([
      useAppStore.getState().endCurrentQuarter(),
      useAppStore.getState().endCurrentQuarter(),
      useAppStore.getState().endCurrentQuarter(),
    ]);

    const afterState = useAppStore.getState();
    const updatedRun = afterState.activeRuns.find(
      (r) => r.runId === initialRunId,
    );

    expect(afterState.isResolvingQuarter).toBe(false);
    expect(afterState.screen).toBe('recap');
    expect(updatedRun?.state.currentQuarter).toBe(1);
    expect(updatedRun?.state.recapHistory).toHaveLength(1);
    expect(afterState.latestRecap?.quarter).toBe(1);

    // Verify Dexie persisted exactly 1 resolved quarter as well
    const storedRun = await db.activeRuns.get(initialRunId!);
    expect(storedRun?.state.currentQuarter).toBe(1);
    expect(storedRun?.state.recapHistory).toHaveLength(1);
  });
});

describe('useAppStore wipe & delete actions', () => {
  it('deleting an imported pack removes both the pack and its associated saved run from store and Dexie while leaving other packs intact', async () => {
    await useAppStore.getState().bootstrap();

    const packA = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'imported-pack-a',
      packVersion: '1.0.0',
      title: 'Imported Pack A',
    });
    const packB = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'imported-pack-b',
      packVersion: '1.0.0',
      title: 'Imported Pack B',
    });

    await useAppStore
      .getState()
      .installValidatedPack(packA, 'a'.repeat(64), 'file');
    await useAppStore
      .getState()
      .installValidatedPack(packB, 'b'.repeat(64), 'file');

    // Start runs on both imported packs and advance Pack A by 1 quarter
    await useAppStore.getState().startChapter('imported-pack-b');
    const runBId = useAppStore.getState().currentRunId!;
    await useAppStore.getState().startChapter('imported-pack-a');
    const runAId = useAppStore.getState().currentRunId!;
    await useAppStore.getState().endCurrentQuarter();

    expect(useAppStore.getState().installedPacks.map((p) => p.packId)).toContain(
      'imported-pack-a',
    );
    expect(useAppStore.getState().activeRuns).toHaveLength(2);

    // Built-in chapter cannot be deleted
    await useAppStore.getState().removeCustomPack('ch01-basics');
    expect(
      useAppStore.getState().installedPacks.some((p) => p.packId === 'ch01-basics'),
    ).toBe(true);

    // Delete imported-pack-a -> removes pack AND its saved run, resets active screen to hub
    await useAppStore.getState().removeCustomPack('imported-pack-a');

    const afterState = useAppStore.getState();
    expect(afterState.installedPacks.map((p) => p.packId)).not.toContain(
      'imported-pack-a',
    );
    expect(afterState.installedPacks.map((p) => p.packId)).toContain(
      'imported-pack-b',
    );
    expect(afterState.installedPacks.map((p) => p.packId)).toContain(
      'ch01-basics',
    );
    expect(afterState.activeRuns.map((r) => r.runId)).toEqual([runBId]);
    expect(afterState.activeRuns.some((r) => r.runId === runAId)).toBe(false);
    expect(afterState.currentRunId).toBeNull();
    expect(afterState.screen).toBe('hub');

    // Verify Dexie repository matches store state
    expect(await db.installedPacks.get('imported-pack-a')).toBeUndefined();
    expect(await db.installedPacks.get('imported-pack-b')).toBeDefined();
    expect(await db.activeRuns.get(runAId)).toBeUndefined();
    expect(await db.activeRuns.get(runBId)).toBeDefined();
  });

  it('resetAllData clears all saved runs and imported packs without corrupting built-in chapters', async () => {
    await useAppStore.getState().bootstrap();

    const customPack = ChapterPackSchema.parse({
      ...JSON.parse(JSON.stringify(ch01Basics)),
      packId: 'imported-reset-test',
      packVersion: '1.0.0',
      title: 'Imported Reset Test',
    });

    await useAppStore
      .getState()
      .installValidatedPack(customPack, 'f'.repeat(64), 'file');
    await useAppStore.getState().startChapter('ch01-basics');
    await useAppStore.getState().startChapter('imported-reset-test');
    await useAppStore.getState().endCurrentQuarter();
    useAppStore.getState().openSettingsModal();

    expect(useAppStore.getState().activeRuns).toHaveLength(2);
    expect(useAppStore.getState().installedPacks).toHaveLength(2);

    await useAppStore.getState().resetAllData();

    const resetState = useAppStore.getState();
    expect(resetState.activeRuns).toEqual([]);
    expect(resetState.completedDossier).toEqual([]);
    expect(resetState.currentRunId).toBeNull();
    expect(resetState.latestRecap).toBeNull();
    expect(resetState.screen).toBe('hub');
    expect(resetState.isSettingsModalOpen).toBe(false);

    // Built-in Chapter 1 remains intact in both store and Dexie
    expect(resetState.installedPacks).toHaveLength(1);
    expect(resetState.installedPacks[0]!.packId).toBe('ch01-basics');
    expect(resetState.installedPacks[0]!.source).toBe('builtin');

    expect(await db.activeRuns.toArray()).toHaveLength(0);
    expect(await db.completedDossier.toArray()).toHaveLength(0);
    const dbPacks = await db.installedPacks.toArray();
    expect(dbPacks).toHaveLength(1);
    expect(dbPacks[0]!.packId).toBe('ch01-basics');

    // Built-in chapter can immediately start a clean new run after reset
    await useAppStore.getState().startChapter('ch01-basics');
    expect(useAppStore.getState().activeRuns).toHaveLength(1);
    expect(useAppStore.getState().screen).toBe('board');
  });
});

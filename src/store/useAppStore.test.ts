import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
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
    ).toBe(1);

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
    expect(updatedRun?.state.currentQuarter).toBe(2);
    expect(updatedRun?.state.recapHistory).toHaveLength(1);
    expect(afterState.latestRecap?.quarter).toBe(1);

    // Verify Dexie persisted exactly 1 resolved quarter as well
    const storedRun = await db.activeRuns.get(initialRunId!);
    expect(storedRun?.state.currentQuarter).toBe(2);
    expect(storedRun?.state.recapHistory).toHaveLength(1);
  });
});

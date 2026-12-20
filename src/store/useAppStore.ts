import { create } from 'zustand';
import {
  removeQueuedOrder,
  resolveQuarter,
  setQueuedOrder,
  type QuarterRecap,
  type TradeSide,
} from '../domain/engine';
import type { ChapterPack } from '../domain/schema';
import {
  deleteActiveRun,
  deleteInstalledPack,
  installPackRecord,
  listActiveRuns,
  listCompletedDossier,
  listInstalledPacks,
  recordCompletedRun,
  saveActiveRunState,
  seedBuiltinPacks,
  startNewChapterRun,
  wipeAllUserData,
  type ActiveRunRecord,
  type CompletedDossierRecord,
  type InstalledPackRecord,
  type PackSource,
} from '../storage/db';

export type ActiveScreen = 'hub' | 'board' | 'recap';

export interface TradeSheetTarget {
  companyId: string;
  side: TradeSide;
}

interface AppState {
  isBootstrapping: boolean;
  isResolvingQuarter: boolean;
  bootError: string | null;
  screen: ActiveScreen;
  installedPacks: InstalledPackRecord[];
  activeRuns: ActiveRunRecord[];
  completedDossier: CompletedDossierRecord[];
  currentRunId: string | null;
  latestRecap: QuarterRecap | null;
  tradeSheet: TradeSheetTarget | null;
  isImportModalOpen: boolean;
  isSettingsModalOpen: boolean;
  toastMessage: string | null;

  bootstrap: () => Promise<void>;
  refreshFromDb: () => Promise<void>;
  startChapter: (packId: string) => Promise<void>;
  resumeRun: (runId: string) => void;
  abandonRun: (runId: string) => Promise<void>;
  goToHub: () => void;
  openTradeSheet: (companyId: string, side: TradeSide) => void;
  closeTradeSheet: () => void;
  submitTradeOrder: (
    companyId: string,
    side: TradeSide,
    quantity: number,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  clearCompanyOrder: (
    companyId: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  endCurrentQuarter: () => Promise<void>;
  proceedFromRecap: () => Promise<void>;
  openImportModal: () => void;
  closeImportModal: () => void;
  openSettingsModal: () => void;
  closeSettingsModal: () => void;
  installValidatedPack: (
    pack: ChapterPack,
    sha256: string,
    source: PackSource,
    sourceUrl?: string,
  ) => Promise<
    | { ok: true; status: 'installed' | 'updated' | 'duplicate' }
    | { ok: false; error: string }
  >;
  removeCustomPack: (packId: string) => Promise<void>;
  resetAllData: () => Promise<void>;
  showToast: (message: string) => void;
  dismissToast: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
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

  bootstrap: async () => {
    set({ isBootstrapping: true, bootError: null });
    try {
      await seedBuiltinPacks();
      const [installedPacks, activeRuns, completedDossier] = await Promise.all([
        listInstalledPacks(),
        listActiveRuns(),
        listCompletedDossier(),
      ]);
      set({
        isBootstrapping: false,
        installedPacks,
        activeRuns,
        completedDossier,
      });
    } catch (err) {
      set({
        isBootstrapping: false,
        bootError:
          err instanceof Error
            ? err.message
            : 'Unable to initialize local storage.',
      });
    }
  },

  refreshFromDb: async () => {
    const [installedPacks, activeRuns, completedDossier] = await Promise.all([
      listInstalledPacks(),
      listActiveRuns(),
      listCompletedDossier(),
    ]);
    set({ installedPacks, activeRuns, completedDossier });
  },

  startChapter: async (packId: string) => {
    const run = await startNewChapterRun(packId);
    const activeRuns = await listActiveRuns();
    set({
      activeRuns,
      currentRunId: run.runId,
      latestRecap: null,
      tradeSheet: null,
      screen: 'board',
    });
  },

  resumeRun: (runId: string) => {
    const run = get().activeRuns.find((r) => r.runId === runId);
    if (!run) return;
    if (run.state.status === 'completed' && run.state.recapHistory.length > 0) {
      const last = run.state.recapHistory[run.state.recapHistory.length - 1]!;
      set({
        currentRunId: run.runId,
        latestRecap: last,
        tradeSheet: null,
        screen: 'recap',
      });
      return;
    }
    set({
      currentRunId: run.runId,
      latestRecap: null,
      tradeSheet: null,
      screen: 'board',
    });
  },

  abandonRun: async (runId: string) => {
    await deleteActiveRun(runId);
    const activeRuns = await listActiveRuns();
    set((s) => ({
      activeRuns,
      currentRunId: s.currentRunId === runId ? null : s.currentRunId,
      screen: s.currentRunId === runId ? 'hub' : s.screen,
    }));
  },

  goToHub: () => {
    set({ screen: 'hub', tradeSheet: null });
  },

  openTradeSheet: (companyId, side) => {
    set({ tradeSheet: { companyId, side } });
  },

  closeTradeSheet: () => {
    set({ tradeSheet: null });
  },

  submitTradeOrder: async (companyId, side, quantity) => {
    const { currentRunId, activeRuns } = get();
    const run = activeRuns.find((r) => r.runId === currentRunId);
    if (!run) return { ok: false, error: 'No active chapter run found.' };

    const result = setQueuedOrder(run.state, { companyId, side, quantity });
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const saved = await saveActiveRunState(run.runId, result.value);
    set((s) => ({
      activeRuns: s.activeRuns.map((r) => (r.runId === saved.runId ? saved : r)),
      tradeSheet: null,
    }));
    return { ok: true };
  },

  clearCompanyOrder: async (companyId) => {
    const { currentRunId, activeRuns } = get();
    const run = activeRuns.find((r) => r.runId === currentRunId);
    if (!run) return { ok: false, error: 'No active chapter run found.' };

    const result = removeQueuedOrder(run.state, companyId);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const saved = await saveActiveRunState(run.runId, result.value);
    set((s) => ({
      activeRuns: s.activeRuns.map((r) => (r.runId === saved.runId ? saved : r)),
      tradeSheet: null,
    }));
    return { ok: true };
  },

  endCurrentQuarter: async () => {
    if (get().isResolvingQuarter) return;
    const { currentRunId, activeRuns } = get();
    const run = activeRuns.find((r) => r.runId === currentRunId);
    if (!run) return;

    set({ isResolvingQuarter: true });
    try {
      const outcome = resolveQuarter(run.state, run.frozenPackSnapshot);
      if (!outcome.ok) {
        get().showToast(outcome.error);
        return;
      }

      const saved = await saveActiveRunState(run.runId, outcome.value.state);
      set((s) => ({
        activeRuns: s.activeRuns.map((r) =>
          r.runId === saved.runId ? saved : r,
        ),
        latestRecap: outcome.value.recap,
        tradeSheet: null,
        screen: 'recap',
      }));
    } finally {
      set({ isResolvingQuarter: false });
    }
  },

  proceedFromRecap: async () => {
    const { currentRunId, activeRuns } = get();
    const run = activeRuns.find((r) => r.runId === currentRunId);
    if (!run) {
      set({ screen: 'hub', latestRecap: null });
      return;
    }

    if (run.state.status === 'completed') {
      await recordCompletedRun(run);
      const [nextActiveRuns, nextDossier] = await Promise.all([
        listActiveRuns(),
        listCompletedDossier(),
      ]);
      set({
        activeRuns: nextActiveRuns,
        completedDossier: nextDossier,
        currentRunId: null,
        latestRecap: null,
        screen: 'hub',
        toastMessage: `Completed "${run.frozenPackSnapshot.title}" — added to your Investor Dossier.`,
      });
      return;
    }

    set({
      screen: 'board',
      latestRecap: null,
    });
  },

  openImportModal: () => set({ isImportModalOpen: true }),
  closeImportModal: () => set({ isImportModalOpen: false }),
  openSettingsModal: () => set({ isSettingsModalOpen: true }),
  closeSettingsModal: () => set({ isSettingsModalOpen: false }),

  installValidatedPack: async (pack, sha256, source, sourceUrl) => {
    const outcome = await installPackRecord(pack, sha256, source, sourceUrl);
    if (!outcome.ok) {
      return { ok: false, error: outcome.error };
    }
    const { status } = outcome;
    const installedPacks = await listInstalledPacks();
    const msg =
      status === 'duplicate'
        ? `"${pack.title}" is already installed.`
        : status === 'updated'
          ? `Updated "${pack.title}" (v${pack.packVersion}). Active runs remain unaffected.`
          : `Installed "${pack.title}" (v${pack.packVersion}).`;
    set({
      installedPacks,
      isImportModalOpen: false,
      toastMessage: msg,
    });
    return { ok: true, status };
  },

  removeCustomPack: async (packId: string) => {
    const deleted = await deleteInstalledPack(packId);
    if (!deleted) return;

    const [installedPacks, activeRuns, completedDossier] = await Promise.all([
      listInstalledPacks(),
      listActiveRuns(),
      listCompletedDossier(),
    ]);

    set((s) => {
      const activeRunStillExists =
        s.currentRunId !== null &&
        activeRuns.some((r) => r.runId === s.currentRunId);
      return {
        installedPacks,
        activeRuns,
        completedDossier,
        currentRunId: activeRunStillExists ? s.currentRunId : null,
        latestRecap: activeRunStillExists ? s.latestRecap : null,
        tradeSheet: activeRunStillExists ? s.tradeSheet : null,
        screen: activeRunStillExists ? s.screen : 'hub',
        toastMessage:
          'Deleted imported chapter pack and its associated saved progress.',
      };
    });
  },

  resetAllData: async () => {
    await wipeAllUserData();
    const [installedPacks, activeRuns, completedDossier] = await Promise.all([
      listInstalledPacks(),
      listActiveRuns(),
      listCompletedDossier(),
    ]);
    set({
      installedPacks,
      activeRuns,
      completedDossier,
      currentRunId: null,
      latestRecap: null,
      tradeSheet: null,
      screen: 'hub',
      isImportModalOpen: false,
      isSettingsModalOpen: false,
      isResolvingQuarter: false,
      toastMessage: 'Reset all saved progress and imported chapter packs.',
    });
  },

  showToast: (message: string) => set({ toastMessage: message }),
  dismissToast: () => set({ toastMessage: null }),
}));

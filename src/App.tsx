import { useEffect } from 'react';
import { X } from 'lucide-react';
import { getBoardCompanies } from './domain/engine';
import { useAppStore } from './store/useAppStore';
import { HubScreen } from './screens/HubScreen';
import { TradingBoardScreen } from './screens/TradingBoardScreen';
import { QuarterRecapScreen } from './screens/QuarterRecapScreen';
import { TradeSheet } from './components/TradeSheet';
import { ImportPackModal } from './components/ImportPackModal';
import { SettingsModal } from './components/SettingsModal';

export function App() {
  const {
    isBootstrapping,
    isResolvingQuarter,
    bootError,
    screen,
    installedPacks,
    activeRuns,
    completedDossier,
    currentRunId,
    latestRecap,
    tradeSheet,
    isImportModalOpen,
    isSettingsModalOpen,
    toastMessage,
    bootstrap,
    refreshFromDb,
    startChapter,
    resumeRun,
    goToHub,
    openTradeSheet,
    closeTradeSheet,
    submitTradeOrder,
    clearCompanyOrder,
    endCurrentQuarter,
    proceedFromRecap,
    openImportModal,
    closeImportModal,
    openSettingsModal,
    closeSettingsModal,
    installValidatedPack,
    removeCustomPack,
    resetAllData,
    showToast,
    dismissToast,
  } = useAppStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => dismissToast(), 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage, dismissToast]);

  if (isBootstrapping) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-gutter-xl">
        <div className="bg-surface-card border border-outline rounded-md p-gutter-xl flex flex-col items-center gap-gutter-sm text-center max-w-xs w-full">
          <h1 className="font-headline text-headline-md text-on-surface">
            Bull &amp; Bear
          </h1>
          <p className="font-body text-body-sm text-on-surface-muted">
            Opening your local ledger…
          </p>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-gutter-xl">
        <div className="bg-surface-card border border-outline rounded-md p-gutter-xl flex flex-col gap-gutter-md max-w-md w-full">
          <h1 className="font-headline text-headline-md text-on-surface">
            Bull &amp; Bear
          </h1>
          <p className="font-body text-body-md text-error">{bootError}</p>
          <button
            type="button"
            onClick={() => void bootstrap()}
            className="min-h-11 px-gutter-lg rounded-[8px] bg-primary text-on-primary font-label text-label-md"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const currentRun =
    activeRuns.find((run) => run.runId === currentRunId) ?? null;

  const activeBoardCompanies = currentRun
    ? getBoardCompanies(currentRun.state, currentRun.frozenPackSnapshot)
    : [];
  const activeTradeCompany = tradeSheet
    ? activeBoardCompanies.find((c) => c.id === tradeSheet.companyId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-surface text-on-surface relative">
      {screen === 'hub' && (
        <HubScreen
          installedPacks={installedPacks}
          activeRuns={activeRuns}
          completedDossier={completedDossier}
          onResumeRun={resumeRun}
          onStartChapter={(packId) => void startChapter(packId)}
          onDeletePack={removeCustomPack}
          onOpenImport={openImportModal}
          onOpenSettings={openSettingsModal}
        />
      )}

      {screen === 'board' && currentRun && (
        <TradingBoardScreen
          run={currentRun}
          isResolving={isResolvingQuarter}
          onBackToHub={goToHub}
          onOpenTrade={openTradeSheet}
          onClearOrder={async (companyId) => {
            const res = await clearCompanyOrder(companyId);
            if (!res.ok) showToast(res.error);
            return res;
          }}
          onEndQuarter={endCurrentQuarter}
        />
      )}

      {screen === 'recap' && currentRun && latestRecap && (
        <QuarterRecapScreen
          run={currentRun}
          recap={latestRecap}
          onProceed={proceedFromRecap}
        />
      )}

      {/* Trade Sheet Bottom Sheet */}
      {screen === 'board' &&
        currentRun &&
        tradeSheet &&
        activeTradeCompany && (
          <TradeSheet
            key={`${activeTradeCompany.id}-${tradeSheet.side}`}
            company={activeTradeCompany}
            side={tradeSheet.side}
            runState={currentRun.state}
            onClose={closeTradeSheet}
            onConfirm={(qty) =>
              submitTradeOrder(activeTradeCompany.id, tradeSheet.side, qty)
            }
            onRemoveExisting={() => clearCompanyOrder(activeTradeCompany.id)}
          />
        )}

      {/* Add Chapter Pack Modal */}
      {isImportModalOpen && (
        <ImportPackModal
          installedPacks={installedPacks}
          onClose={closeImportModal}
          onInstall={async (result, source, sourceUrl) => {
            const res = await installValidatedPack(
              result.pack,
              result.sha256,
              source,
              sourceUrl,
            );
            return res.ok ? { ok: true } : { ok: false, error: res.error };
          }}
        />
      )}

      {/* Settings & Progress Backup Modal */}
      {isSettingsModalOpen && (
        <SettingsModal
          installedPacks={installedPacks}
          onClose={closeSettingsModal}
          onProgressImported={refreshFromDb}
          onDeletePack={removeCustomPack}
          onResetAllData={resetAllData}
        />
      )}

      {/* Calm Toast Banner */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-32px)] max-w-md">
          <div
            role="status"
            className="animate-surface-enter bg-slate-ink text-on-primary rounded-md px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm border border-outline-strong/30"
          >
            <span className="font-body text-body-sm">{toastMessage}</span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="shrink-0 p-1 rounded hover:bg-white/10"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

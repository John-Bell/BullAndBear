import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RotateCcw,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  exportProgressJson,
  importProgressJson,
  type InstalledPackRecord,
} from '../storage/db';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsModalProps {
  installedPacks: InstalledPackRecord[];
  onClose: () => void;
  onProgressImported: () => Promise<void>;
  onDeletePack: (packId: string) => Promise<void>;
  onResetAllData: () => Promise<void>;
}

export function SettingsModal({
  installedPacks,
  onClose,
  onProgressImported,
  onDeletePack,
  onResetAllData,
}: SettingsModalProps) {
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [packPendingDelete, setPackPendingDelete] =
    useState<InstalledPackRecord | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !packPendingDelete && !confirmResetAll) {
        onClose();
      }
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [onClose, packPendingDelete, confirmResetAll]);

  const handleExport = async () => {
    try {
      const json = await exportProgressJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bull-and-bear-progress-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setStatusMessage({
        type: 'success',
        text: 'Progress backup downloaded to your device.',
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Could not export progress backup.',
      });
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const outcome = await importProgressJson(text);
      if (!outcome.ok) {
        setStatusMessage({ type: 'error', text: outcome.error });
        return;
      }
      await onProgressImported();
      setStatusMessage({
        type: 'success',
        text: `Restored ${outcome.activeRunsImported} active run(s) and ${outcome.dossierImported} dossier record(s).`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Could not read the selected backup file.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 bg-scrim/55 flex items-end md:items-center justify-center p-0 md:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="animate-surface-enter w-full max-w-md bg-surface-card border border-outline rounded-t-lg md:rounded-md p-gutter-xl flex flex-col gap-gutter-lg max-h-[92vh] overflow-y-auto"
      >
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2
              id="settings-modal-title"
              className="font-headline text-headline-md text-on-surface"
            >
              Settings &amp; Saves
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              All progress is stored privately on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] border border-outline text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Offline Status */}
        <div className="bg-surface-subtle border border-outline rounded-md p-gutter-md flex items-center gap-gutter-sm">
          {isOnline ? (
            <Wifi className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          ) : (
            <WifiOff
              className="w-4 h-4 text-secondary shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="font-body text-body-sm text-on-surface">
            {isOnline
              ? 'Online — cached for offline play'
              : 'Offline mode — all chapters and saves work locally'}
          </span>
        </div>

        {/* Export / Import Progress */}
        <div className="flex flex-col gap-gutter-sm">
          <h3 className="font-label text-label-sm uppercase text-on-surface-muted">
            Progress Backup (JSON)
          </h3>
          <div className="grid grid-cols-2 gap-gutter-sm">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-md rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Export</span>
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleImportFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-md rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Import</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={
              statusMessage.type === 'success'
                ? 'bg-primary-container text-on-primary-container border border-outline rounded-md p-gutter-md flex items-start gap-gutter-sm font-body text-body-sm'
                : 'bg-error-container text-on-error-container border border-outline rounded-md p-gutter-md font-body text-body-sm'
            }
          >
            {statusMessage.type === 'success' && (
              <CheckCircle2
                className="w-4 h-4 text-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* Installed Chapter Packs */}
        <div className="flex flex-col gap-gutter-sm">
          <h3 className="font-label text-label-sm uppercase text-on-surface-muted">
            Installed Chapter Packs ({installedPacks.length})
          </h3>
          <div className="flex flex-col gap-gutter-xs">
            {installedPacks.map((record) => (
              <div
                key={record.packId}
                className="bg-surface-subtle border border-outline rounded-[8px] p-gutter-md flex items-center justify-between gap-gutter-sm"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-label text-label-md text-on-surface truncate">
                    {record.pack.title}
                  </span>
                  <span className="font-mono text-body-sm text-on-surface-muted tabular-nums">
                    v{record.packVersion} · {record.source} ·{' '}
                    {record.sha256.slice(0, 8)}
                  </span>
                </div>
                {record.source !== 'builtin' && (
                  <button
                    type="button"
                    aria-label={`Delete ${record.pack.title}`}
                    onClick={() => setPackPendingDelete(record)}
                    className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-error hover:bg-error-container transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Reset / Wipe All Data */}
        <div className="pt-gutter-md border-t border-outline flex flex-col gap-gutter-sm">
          <h3 className="font-label text-label-sm uppercase text-error">
            Danger Zone
          </h3>
          <button
            type="button"
            onClick={() => setConfirmResetAll(true)}
            className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-md rounded-[8px] bg-surface-card border border-error text-error font-label text-label-md hover:bg-error-container transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Reset All Progress &amp; Imported Packs</span>
          </button>
        </div>

        <footer className="pt-gutter-sm border-t border-outline">
          <button
            type="button"
            onClick={onClose}
            className="w-full inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity"
          >
            Done
          </button>
        </footer>
      </section>

      {packPendingDelete && (
        <ConfirmDialog
          title={`Delete "${packPendingDelete.pack.title}"?`}
          description="This permanently removes this imported chapter pack along with any saved runs and dossier history for it. Other chapters remain untouched."
          confirmLabel="Delete Pack"
          onCancel={() => setPackPendingDelete(null)}
          onConfirm={async () => {
            await onDeletePack(packPendingDelete.packId);
            setPackPendingDelete(null);
          }}
        />
      )}

      {confirmResetAll && (
        <ConfirmDialog
          title="Reset All Progress & Imported Packs?"
          description="This permanently clears all saved runs, Investor Dossier history, and user-imported chapter packs from this device. Built-in chapters will stay intact."
          confirmLabel="Reset Everything"
          onCancel={() => setConfirmResetAll(false)}
          onConfirm={async () => {
            await onResetAllData();
            setConfirmResetAll(false);
          }}
        />
      )}
    </div>
  );
}

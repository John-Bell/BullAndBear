import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchAndValidatePackFromUrl,
  validatePackBytes,
  type ValidatedPackResult,
} from '../domain/schema';
import {
  BUILTIN_PACK_IDS,
  type InstalledPackRecord,
  type PackSource,
} from '../storage/db';

interface ImportPackModalProps {
  installedPacks: InstalledPackRecord[];
  onClose: () => void;
  onInstall: (
    result: ValidatedPackResult,
    source: PackSource,
    sourceUrl?: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function ImportPackModal({
  installedPacks,
  onClose,
  onInstall,
}: ImportPackModalProps) {
  const [activeTab, setActiveTab] = useState<'url' | 'file'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [validated, setValidated] = useState<{
    result: ValidatedPackResult;
    source: PackSource;
    sourceUrl?: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleFetchUrl = async () => {
    setIsValidating(true);
    setErrorMessage(null);
    setValidated(null);

    const outcome = await fetchAndValidatePackFromUrl(urlInput);
    setIsValidating(false);

    if (!outcome.ok) {
      setErrorMessage(outcome.error);
      return;
    }

    setValidated({
      result: outcome.data,
      source: 'url',
      sourceUrl: urlInput.trim(),
    });
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setSelectedFileName(file.name);
    setIsValidating(true);
    setErrorMessage(null);
    setValidated(null);

    try {
      const buffer = await file.arrayBuffer();
      const outcome = await validatePackBytes(new Uint8Array(buffer));
      setIsValidating(false);
      if (!outcome.ok) {
        setErrorMessage(outcome.error);
        return;
      }
      setValidated({
        result: outcome.data,
        source: 'file',
      });
    } catch {
      setIsValidating(false);
      setErrorMessage('Could not read the selected file.');
    }
  };

  const handleInstall = async () => {
    if (!validated || isInstalling || isBuiltinCollision || isExactDuplicate) {
      return;
    }
    setIsInstalling(true);
    setErrorMessage(null);
    const outcome = await onInstall(
      validated.result,
      validated.source,
      validated.sourceUrl,
    );
    setIsInstalling(false);
    if (!outcome.ok) {
      setErrorMessage(outcome.error);
    }
  };

  const existingMatch = validated
    ? installedPacks.find((p) => p.packId === validated.result.pack.packId)
    : undefined;
  const isBuiltinCollision =
    validated !== null &&
    (existingMatch?.source === 'builtin' ||
      BUILTIN_PACK_IDS.has(validated.result.pack.packId));
  const isExactDuplicate =
    !isBuiltinCollision &&
    existingMatch !== undefined &&
    existingMatch.sha256 === validated?.result.sha256;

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
        aria-labelledby="modal-pack-title"
        className="animate-surface-enter w-full max-w-md bg-surface-card border border-outline rounded-t-lg md:rounded-md p-gutter-xl flex flex-col gap-gutter-lg max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2
              id="modal-pack-title"
              className="font-headline text-headline-md text-on-surface"
            >
              Add Chapter Pack
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              Import a custom market scenario to play alongside your chapters.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] border border-outline text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Segmented Toggle */}
        <div
          role="tablist"
          aria-label="Import source"
          className="grid grid-cols-2 gap-gutter-xs p-gutter-xs bg-surface-subtle border border-outline rounded-[8px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'url'}
            onClick={() => {
              setActiveTab('url');
              setErrorMessage(null);
            }}
            className={`min-h-11 px-gutter-md rounded-[8px] font-label text-label-md transition-colors duration-120 ease-state-change ${
              activeTab === 'url'
                ? 'bg-surface-card border border-outline text-on-surface'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            From URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'file'}
            onClick={() => {
              setActiveTab('file');
              setErrorMessage(null);
            }}
            className={`min-h-11 px-gutter-md rounded-[8px] font-label text-label-md transition-colors duration-120 ease-state-change ${
              activeTab === 'file'
                ? 'bg-surface-card border border-outline text-on-surface'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Upload JSON
          </button>
        </div>

        {/* From URL Panel */}
        {activeTab === 'url' ? (
          <div role="tabpanel" className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs w-full">
              <span className="font-label text-label-md text-on-surface">
                Pack URL (HTTPS only)
              </span>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/packs/1970s-stagflation.json"
                className="w-full min-h-11 px-gutter-md rounded-[8px] bg-surface-card border border-outline-strong font-mono text-mono-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </label>

            <button
              type="button"
              disabled={isValidating || !urlInput.trim()}
              onClick={handleFetchUrl}
              className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-lg rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md hover:bg-surface-subtle transition-colors duration-120 ease-state-change disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileCheck2 className="w-4 h-4" aria-hidden="true" />
              <span>{isValidating ? 'Validating…' : 'Fetch & Validate'}</span>
            </button>
          </div>
        ) : (
          <div role="tabpanel" className="flex flex-col gap-gutter-md">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFileChange(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-outline-strong rounded-md p-gutter-lg bg-surface-subtle hover:bg-surface flex flex-col items-center justify-center gap-gutter-sm text-center transition-colors duration-120 ease-state-change"
            >
              <Upload
                className="w-6 h-6 text-on-surface-muted"
                aria-hidden="true"
              />
              <span className="font-label text-label-md text-on-surface">
                {selectedFileName
                  ? selectedFileName
                  : 'Choose a .json chapter pack'}
              </span>
              <span className="font-body text-body-sm text-on-surface-muted">
                Max 200 KB · Files stay local on your device
              </span>
            </button>
          </div>
        )}

        {/* Validation Preview Box */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-error-container border border-outline rounded-md p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertCircle
              className="w-5 h-5 text-error shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-error-container">
                Validation failed
              </span>
              <span className="font-body text-body-sm text-on-error-container">
                {errorMessage}
              </span>
            </div>
          </div>
        )}

        {validated && isBuiltinCollision && (
          <div
            role="alert"
            className="bg-error-container border border-outline rounded-md p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertCircle
              className="w-5 h-5 text-error shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-error-container">
                Built-in pack ID reserved
              </span>
              <span className="font-body text-body-sm text-on-error-container">
                Cannot overwrite built-in chapter pack &ldquo;
                {validated.result.pack.packId}&rdquo;. Give your custom pack a
                unique packId.
              </span>
            </div>
          </div>
        )}

        {validated && !isBuiltinCollision && (
          <div
            role="status"
            className="bg-primary-container border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
          >
            <div className="flex items-start gap-gutter-sm">
              <CheckCircle2
                className="w-5 h-5 text-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-label text-label-md text-on-primary-container">
                  {validated.result.pack.title} (v
                  {validated.result.pack.packVersion}) —{' '}
                  {validated.result.pack.rules.totalQuarters} Quarters,{' '}
                  {validated.result.pack.companies.length} Companies,{' '}
                  {isExactDuplicate ? 'Already installed' : 'Validated'}
                </span>
                <span className="font-body text-body-sm text-on-primary-container">
                  {isExactDuplicate
                    ? 'Already installed — this pack matches your installed copy.'
                    : existingMatch
                      ? 'Will update the installed pack. Active runs keep their frozen snapshot.'
                      : 'Your existing saves and progress will not be affected.'}
                </span>
                <span className="font-mono text-body-sm text-on-primary-container/80 tabular-nums">
                  SHA-256: {validated.result.sha256.slice(0, 16)}…
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <footer className="grid grid-cols-2 gap-gutter-sm pt-gutter-md border-t border-outline">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-lg hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              !validated ||
              isInstalling ||
              isExactDuplicate ||
              isBuiltinCollision
            }
            onClick={handleInstall}
            className="inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-120 ease-state-change disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isInstalling
              ? 'Installing…'
              : isExactDuplicate
                ? 'Already Installed'
                : existingMatch && !isBuiltinCollision
                  ? 'Update Pack'
                  : 'Install Pack'}
          </button>
        </footer>
      </section>
    </div>
  );
}

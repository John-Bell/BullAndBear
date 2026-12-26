import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileJson,
  Link2,
  Plus,
  Scale,
  Settings,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getPortfolioSummary } from '../domain/engine';
import {
  formatQuarterLabel,
  formatSignedPct,
  formatWholeMoney,
} from '../domain/format';
import type {
  ActiveRunRecord,
  CompletedDossierRecord,
  InstalledPackRecord,
} from '../storage/db';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface HubScreenProps {
  installedPacks: InstalledPackRecord[];
  activeRuns: ActiveRunRecord[];
  completedDossier: CompletedDossierRecord[];
  onResumeRun: (runId: string) => void;
  onStartChapter: (packId: string) => void;
  onDeletePack: (packId: string) => Promise<void>;
  onOpenImport: () => void;
  onOpenSettings: () => void;
}

function getConceptIcon(concept: string) {
  const lower = concept.toLowerCase();
  if (lower.includes('dividend')) return Wallet;
  if (lower.includes('risk') || lower.includes('spread')) return Scale;
  if (lower.includes('bull') || lower.includes('bear') || lower.includes('cycle'))
    return TrendingUp;
  return Sparkles;
}

export function HubScreen({
  installedPacks,
  activeRuns,
  completedDossier,
  onResumeRun,
  onStartChapter,
  onDeletePack,
  onOpenImport,
  onOpenSettings,
}: HubScreenProps) {
  const [packPendingDelete, setPackPendingDelete] =
    useState<InstalledPackRecord | null>(null);

  const latestActiveRun = activeRuns[0] ?? null;
  const activeRunByPack = new Map(activeRuns.map((run) => [run.packId, run]));

  const bestBeatByPack = new Map<string, CompletedDossierRecord>();
  for (const entry of completedDossier) {
    const prev = bestBeatByPack.get(entry.packId);
    if (!prev || entry.beatIndexPct > prev.beatIndexPct) {
      bestBeatByPack.set(entry.packId, entry);
    }
  }

  const completedUniqueCount = bestBeatByPack.size;
  const firstRunBeats = Array.from(bestBeatByPack.values()).map(
    (d) => d.firstRun?.beatIndexPct ?? d.beatIndexPct,
  );
  const overallBestFirstRun =
    firstRunBeats.length > 0 ? Math.max(...firstRunBeats) : null;
  const firstRunDrawdowns = Array.from(bestBeatByPack.values()).map(
    (d) => d.firstRun?.maxDrawdownPct ?? d.maxDrawdownPct ?? 0,
  );
  const worstFirstRunDrawdown =
    firstRunDrawdowns.length > 0 ? Math.min(...firstRunDrawdowns) : null;

  const unlockedConcepts = Array.from(
    new Set(completedDossier.flatMap((d) => d.conceptsUnlocked)),
  );

  const latestSummary = latestActiveRun
    ? getPortfolioSummary(latestActiveRun.state)
    : null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-surface border-b border-outline">
        <div className="max-w-2xl mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-headline-md md:text-headline-lg text-on-surface tracking-tight">
            Bull &amp; Bear
          </h1>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={onOpenImport}
              className="shrink-0 inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-md py-gutter-sm rounded-[8px] bg-surface-card border border-outline text-on-surface font-label text-label-md transition-colors duration-120 ease-state-change hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Import Pack</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-on-surface transition-colors duration-120 ease-state-change hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Settings className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-xl pb-section">
        {/* Prominent Resume Active Run Card */}
        {latestActiveRun && latestSummary && (
          <section aria-labelledby="active-run-heading">
            <article className="bg-surface-card border border-outline-strong rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center gap-gutter-sm">
                    <span
                      role="status"
                      aria-label="Active run"
                      className="inline-block w-2.5 h-2.5 rounded-full bg-primary"
                    />
                    <span className="font-label text-label-sm uppercase text-primary">
                      Active Run
                    </span>
                  </div>
                  <h2
                    id="active-run-heading"
                    className="font-headline text-headline-md text-on-surface text-balance"
                  >
                    {latestActiveRun.frozenPackSnapshot.chapterNumber
                      ? `Chapter ${latestActiveRun.frozenPackSnapshot.chapterNumber}: `
                      : ''}
                    {latestActiveRun.frozenPackSnapshot.title} —{' '}
                    {formatQuarterLabel(latestActiveRun.state.currentQuarter)}
                  </h2>
                </div>
              </header>

              <div className="grid grid-cols-2 gap-gutter-md bg-surface-subtle border border-outline rounded-[8px] p-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Net Worth
                  </span>
                  <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                    {formatWholeMoney(
                      latestSummary.totalValue,
                      latestActiveRun.state.currencySymbol,
                    )}
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-md">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Index Benchmark
                  </span>
                  <span className="font-mono text-mono-lg text-on-surface-muted tabular-nums">
                    {formatWholeMoney(
                      latestSummary.indexBenchmarkValue,
                      latestActiveRun.state.currencySymbol,
                    )}
                  </span>
                </div>
              </div>

              <footer>
                <button
                  type="button"
                  onClick={() => onResumeRun(latestActiveRun.runId)}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-11 px-gutter-lg py-gutter-sm rounded-[8px] bg-primary text-on-primary font-label text-label-lg transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:opacity-80"
                >
                  <span>
                    Continue{' '}
                    {formatQuarterLabel(latestActiveRun.state.currentQuarter)}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </footer>
            </article>
          </section>
        )}

        {/* Investor Dossier Summary Strip */}
        <section
          aria-labelledby="dossier-heading"
          className="flex flex-col gap-gutter-sm"
        >
          <h2
            id="dossier-heading"
            className="font-headline text-headline-sm text-on-surface"
          >
            Investor Dossier
          </h2>
          <article className="bg-surface-card border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Chapters Completed
                </span>
                <span className="font-mono text-mono-md text-on-surface tabular-nums">
                  {completedUniqueCount} / {installedPacks.length}
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-sm">
                <span className="font-body text-body-sm text-on-surface-muted">
                  First-Run Best
                </span>
                <span
                  className={`font-mono text-mono-md tabular-nums ${
                    overallBestFirstRun === null
                      ? 'text-on-surface-muted'
                      : overallBestFirstRun >= 0
                        ? 'text-primary'
                        : 'text-error'
                  }`}
                >
                  {overallBestFirstRun !== null
                    ? formatSignedPct(overallBestFirstRun)
                    : '—'}
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-sm">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Max Drawdown
                </span>
                <span
                  className={`font-mono text-mono-md tabular-nums ${
                    worstFirstRunDrawdown === null
                      ? 'text-on-surface-muted'
                      : worstFirstRunDrawdown < 0
                        ? 'text-error'
                        : 'text-on-surface'
                  }`}
                >
                  {worstFirstRunDrawdown !== null
                    ? formatSignedPct(worstFirstRunDrawdown)
                    : '—'}
                </span>
              </div>
            </div>

            <div className="pt-gutter-md border-t border-outline flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm uppercase text-on-surface-muted">
                Unlocked Concepts
              </span>
              {unlockedConcepts.length > 0 ? (
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  {unlockedConcepts.map((concept, idx) => {
                    const Icon = getConceptIcon(concept);
                    const badgeStyle =
                      idx % 3 === 0
                        ? 'bg-secondary-container text-on-secondary-container'
                        : idx % 3 === 1
                          ? 'bg-surface-subtle text-on-surface'
                          : 'bg-primary-container text-on-primary-container';
                    return (
                      <span
                        key={concept}
                        className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border border-outline font-label text-label-sm ${badgeStyle}`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{concept}</span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="font-body text-body-sm text-on-surface-muted">
                  Finish Chapter 1 to earn your first investing concept badges.
                </p>
              )}
            </div>
          </article>
        </section>

        {/* Vertical List of Chapter Cards */}
        <section
          aria-labelledby="chapters-heading"
          className="flex flex-col gap-gutter-md"
        >
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <h2
              id="chapters-heading"
              className="font-headline text-headline-sm text-on-surface"
            >
              Chapters
            </h2>
            <span className="font-body text-body-sm text-on-surface-muted">
              {installedPacks.length}{' '}
              {installedPacks.length === 1 ? 'available' : 'available'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-gutter-md">
            {installedPacks.map((record) => {
              const activeRun = activeRunByPack.get(record.packId);
              const bestCompletion = bestBeatByPack.get(record.packId);
              const isCustom = record.source !== 'builtin';
              const kicker = record.pack.chapterNumber
                ? `Chapter ${record.pack.chapterNumber}`
                : 'Community Scenario';

              // In Progress Card
              if (activeRun) {
                return (
                  <article
                    key={record.packId}
                    className="bg-surface-card border border-primary rounded-md p-gutter-lg flex flex-col gap-gutter-md"
                  >
                    <header className="w-full flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm uppercase text-primary">
                          {kicker}
                        </span>
                        <h3 className="font-headline text-headline-sm text-on-surface text-balance">
                          {record.pack.title}
                        </h3>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
                        In Progress
                      </span>
                    </header>
                    <footer className="w-full flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline">
                      <button
                        type="button"
                        onClick={() => onResumeRun(activeRun.runId)}
                        className="flex-1 inline-flex items-center justify-between gap-gutter-sm min-h-11 px-gutter-md rounded-[8px] text-left bg-surface-subtle hover:bg-primary-container/40 transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="font-body text-body-md text-on-surface">
                          {formatQuarterLabel(activeRun.state.currentQuarter)} ·
                          Tap to resume
                        </span>
                        <ChevronRight
                          className="w-5 h-5 text-primary shrink-0"
                          aria-hidden="true"
                        />
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          aria-label={`Delete ${record.pack.title}`}
                          onClick={() => setPackPendingDelete(record)}
                          className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-error hover:bg-error-container transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </footer>
                  </article>
                );
              }

              // Completed Card
              if (bestCompletion) {
                return (
                  <article
                    key={record.packId}
                    className="bg-surface-card border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md"
                  >
                    <header className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm uppercase text-on-surface-muted">
                          {kicker}
                        </span>
                        <h3 className="font-headline text-headline-sm text-on-surface text-balance">
                          {record.pack.title}
                        </h3>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
                        <CheckCircle2
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        />
                        <span>Completed</span>
                      </span>
                    </header>
                    <p className="font-body text-body-md text-on-surface-muted text-pretty">
                      {record.pack.description}
                    </p>
                    <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-body text-body-sm text-on-surface-muted">
                          First Run:{' '}
                          <strong
                            className={`font-mono tabular-nums ${
                              (bestCompletion.firstRun?.beatIndexPct ??
                                bestCompletion.beatIndexPct) >= 0
                                ? 'text-primary'
                                : 'text-error'
                            }`}
                          >
                            {formatSignedPct(
                              bestCompletion.firstRun?.beatIndexPct ??
                                bestCompletion.beatIndexPct,
                            )}
                          </strong>
                          {' · '}Max DD{' '}
                          <strong className="font-mono tabular-nums text-on-surface">
                            {formatSignedPct(
                              bestCompletion.firstRun?.maxDrawdownPct ??
                                bestCompletion.maxDrawdownPct ??
                                0,
                            )}
                          </strong>
                        </span>
                        {bestCompletion.bestReplay && (
                          <span className="font-body text-body-sm text-on-surface-muted">
                            Best Replay:{' '}
                            <strong
                              className={`font-mono tabular-nums ${
                                bestCompletion.bestReplay.beatIndexPct >= 0
                                  ? 'text-primary'
                                  : 'text-error'
                              }`}
                            >
                              {formatSignedPct(
                                bestCompletion.bestReplay.beatIndexPct,
                              )}
                            </strong>
                            {' · '}Max DD{' '}
                            <strong className="font-mono tabular-nums text-on-surface">
                              {formatSignedPct(
                                bestCompletion.bestReplay.maxDrawdownPct,
                              )}
                            </strong>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-gutter-sm">
                        {isCustom && (
                          <button
                            type="button"
                            aria-label={`Delete ${record.pack.title}`}
                            onClick={() => setPackPendingDelete(record)}
                            className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-error hover:bg-error-container transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onStartChapter(record.packId)}
                          className="inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md transition-colors duration-120 ease-state-change hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          Replay
                        </button>
                      </div>
                    </footer>
                  </article>
                );
              }

              // Ready to Play Card (Built-in or Custom Pack)
              return (
                <article
                  key={record.packId}
                  className="bg-surface-card border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md"
                >
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm uppercase text-on-surface-muted">
                        {kicker}
                      </span>
                      <h3 className="font-headline text-headline-sm text-on-surface text-balance">
                        {record.pack.title}
                      </h3>
                    </div>

                    {isCustom && (
                      <span className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container border border-outline font-label text-label-sm">
                        {record.source === 'url' ? (
                          <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <FileJson
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {record.source === 'url'
                            ? 'Loaded from URL'
                            : 'Loaded from File'}
                        </span>
                      </span>
                    )}
                  </header>

                  <p className="font-body text-body-md text-on-surface-muted text-pretty">
                    {record.pack.description}
                  </p>

                  <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline">
                    <span className="font-body text-body-sm text-on-surface-muted">
                      {record.pack.rules.totalQuarters} Quarters ·{' '}
                      {record.pack.companies.length} Companies
                    </span>
                    <div className="flex items-center gap-gutter-sm">
                      {isCustom && (
                        <button
                          type="button"
                          aria-label={`Delete ${record.pack.title}`}
                          onClick={() => setPackPendingDelete(record)}
                          className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-error hover:bg-error-container transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartChapter(record.packId)}
                        className="inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-lg rounded-[8px] bg-primary text-on-primary font-label text-label-md transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span>Start Chapter</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      </main>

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
    </div>
  );
}

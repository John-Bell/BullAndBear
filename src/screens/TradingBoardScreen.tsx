import { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Minus,
  Newspaper,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  getBoardCompanies,
  getCurrentEventCard,
  getPortfolioSummary,
  isOpeningPhase,
  type TradeSide,
} from '../domain/engine';
import { formatQuarterLabel, formatWholeMoney } from '../domain/format';
import type { ActiveRunRecord } from '../storage/db';
import { CompanyCard } from '../components/CompanyCard';

interface TradingBoardScreenProps {
  run: ActiveRunRecord;
  isResolving: boolean;
  onBackToHub: () => void;
  onOpenTrade: (companyId: string, side: TradeSide) => void;
  onEndQuarter: () => Promise<void>;
}

export function TradingBoardScreen({
  run,
  isResolving,
  onBackToHub,
  onOpenTrade,
  onEndQuarter,
}: TradingBoardScreenProps) {
  const [recapExpanded, setRecapExpanded] = useState(true);

  const pack = run.frozenPackSnapshot;
  const { uiUnlocks } = pack;
  const { state } = run;

  const opening = isOpeningPhase(state);
  const summary = getPortfolioSummary(state);
  const companies = getBoardCompanies(state, pack);
  const currentEventCard = getCurrentEventCard(state, pack);
  const lastRecap =
    !opening && state.recapHistory.length > 0
      ? state.recapHistory[state.recapHistory.length - 1]
      : null;

  const queuedCount = state.queuedOrders.length;

  const handleEndQuarter = async () => {
    if (isResolving) return;
    await onEndQuarter();
  };

  const inflationTrendSymbol =
    state.macro?.inflationTrend === 'up'
      ? ' ↑'
      : state.macro?.inflationTrend === 'down'
        ? ' ↓'
        : '';

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-20 bg-surface border-b border-outline">
        <div className="max-w-2xl mx-auto px-page-margin py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={onBackToHub}
              aria-label="Back to Chapter Hub"
              className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-on-surface transition-colors duration-120 ease-state-change hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {formatQuarterLabel(state.currentQuarter)}
            </span>
          </div>

          {/* Conditional Bull/Bear Market Mood Badge (driven by uiUnlocks; hidden during Opening Bell) */}
          {uiUnlocks.showMarketMood && !opening ? (
            state.marketMood === 'bull' ? (
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm uppercase tracking-wider"
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>BULL MARKET</span>
              </span>
            ) : state.marketMood === 'bear' ? (
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-error-container text-on-error-container font-label text-label-sm uppercase tracking-wider"
              >
                <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>BEAR MARKET</span>
              </span>
            ) : (
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-subtle text-on-surface border border-outline font-label text-label-sm uppercase tracking-wider"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>STEADY MARKET</span>
              </span>
            )
          ) : (
            <span className="font-label text-label-md text-on-surface-muted truncate max-w-[180px]">
              {pack.chapterNumber ? `Chapter ${pack.chapterNumber}` : pack.title}
            </span>
          )}
        </div>

        {/* Conditional Macro Dials Bar (driven by uiUnlocks; hidden during Opening Bell) */}
        {uiUnlocks.showMacroDials && !opening && state.macro && (
          <div className="bg-surface-card border-t border-outline">
            <div className="max-w-2xl mx-auto px-page-margin py-gutter-sm flex flex-wrap items-center gap-gutter-sm">
              <span
                role="status"
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-label text-label-sm ${
                  state.macro.inflationPct >= 4
                    ? 'bg-error-container text-on-error-container'
                    : 'bg-surface-subtle text-on-surface border border-outline'
                }`}
              >
                Inflation:{' '}
                <strong className="font-mono tabular-nums">
                  {state.macro.inflationPct.toFixed(1)}%{inflationTrendSymbol}
                </strong>
              </span>
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-subtle text-on-surface border border-outline font-label text-label-sm"
              >
                Interest Rate:{' '}
                <strong className="font-mono tabular-nums">
                  {state.macro.interestRatePct.toFixed(2)}%
                </strong>
              </span>
            </div>
          </div>
        )}

        {/* Collapsible 1-line Last Quarter Recap Strip */}
        {lastRecap && (
          <div className="bg-surface-subtle border-t border-outline">
            <div className="max-w-2xl mx-auto px-page-margin">
              <button
                type="button"
                aria-expanded={recapExpanded}
                aria-controls="recap-banner-text"
                onClick={() => setRecapExpanded((v) => !v)}
                className="w-full min-h-11 py-gutter-xs flex items-center justify-between gap-gutter-sm text-left"
              >
                <span
                  id="recap-banner-text"
                  className={`font-body text-body-sm text-on-surface ${
                    recapExpanded ? '' : 'truncate'
                  }`}
                >
                  <strong className="font-label text-on-surface-muted uppercase">
                    {formatQuarterLabel(lastRecap.quarter)} Summary:
                  </strong>{' '}
                  {recapExpanded
                    ? lastRecap.recapBannerLine
                    : 'Tap to view summary'}
                </span>
                {recapExpanded ? (
                  <ChevronUp
                    className="w-4 h-4 text-on-surface-muted shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronDown
                    className="w-4 h-4 text-on-surface-muted shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-lg pb-gutter-xl">
        {/* Compact Portfolio Summary Bar */}
        <section aria-label="Portfolio Summary">
          <div className="bg-surface-card border border-outline rounded-md p-gutter-md grid grid-cols-3 gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-body text-body-sm text-on-surface-muted">
                Cash Available
              </span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">
                {formatWholeMoney(summary.availableCash, state.currencySymbol)}
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-sm">
              <span className="font-body text-body-sm text-on-surface-muted">
                Holdings
              </span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">
                {formatWholeMoney(summary.holdingsValue, state.currencySymbol)}
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-sm">
              <span className="font-body text-body-sm text-on-surface-muted">
                Total
              </span>
              <span className="font-mono text-mono-md text-primary tabular-nums">
                {formatWholeMoney(summary.totalValue, state.currencySymbol)}
              </span>
            </div>
          </div>
        </section>

        {/* Opening Bell Notice or Current Quarter Market Dispatch */}
        {opening ? (
          <section aria-label="Opening Bell">
            <article className="bg-surface-card border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-primary">
                Opening Bell · Initial Allocation
              </span>
              <p className="font-body text-body-sm text-on-surface-muted text-pretty">
                Queue your initial portfolio at opening share prices before Quarter 1 news hits the market.
              </p>
            </article>
          </section>
        ) : (
          currentEventCard && (
            <section aria-label="Quarter Market Dispatch">
              <article className="bg-surface-card border border-outline-strong rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
                <header className="flex items-center justify-between gap-gutter-sm border-b border-outline pb-gutter-sm">
                  <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm uppercase text-on-surface-muted">
                    <Newspaper
                      className="w-4 h-4 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Market Gazette · {formatQuarterLabel(state.currentQuarter)}
                    </span>
                  </span>
                  <span className="font-label text-label-sm uppercase text-primary">
                    {currentEventCard.category}
                  </span>
                </header>
                <h2 className="font-headline text-headline-sm text-on-surface text-balance">
                  {currentEventCard.headline}
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted text-pretty">
                  {currentEventCard.summary}
                </p>
              </article>
            </section>
          )
        )}

        {/* Scrollable Stack of Company Cards */}
        <section
          aria-labelledby="market-board-heading"
          className="flex flex-col gap-gutter-md"
        >
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <h1
              id="market-board-heading"
              className="font-headline text-headline-md text-on-surface"
            >
              Market Board
            </h1>
            <span className="font-body text-body-sm text-on-surface-muted">
              {uiUnlocks.showPE
                ? `${companies.length} companies · Valuation Unlocked`
                : `${companies.length} companies`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-gutter-md">
            {companies.map((company) => (
              <CompanyCard
                key={company.id}
                company={company}
                currencySymbol={state.currencySymbol}
                uiUnlocks={uiUnlocks}
                onBuy={(id) => onOpenTrade(id, 'buy')}
                onSell={(id) => onOpenTrade(id, 'sell')}
              />
            ))}
          </div>
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 bg-surface-card border-t border-outline">
        <div className="max-w-2xl mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
          <div className="flex flex-col">
            <span className="font-label text-label-sm uppercase text-on-surface-muted">
              {opening ? 'Opening Allocation' : 'Quarter Actions'}
            </span>
            <span className="font-label text-label-lg text-on-surface">
              {queuedCount === 0
                ? 'No trades queued'
                : `${queuedCount} ${queuedCount === 1 ? 'trade' : 'trades'} queued`}
            </span>
          </div>

          <button
            type="button"
            disabled={isResolving}
            onClick={() => void handleEndQuarter()}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-xl py-gutter-sm rounded-[8px] bg-primary text-on-primary font-label text-label-lg transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <span>
              Start {formatQuarterLabel(state.currentQuarter + 1)} →
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}

import { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Minus,
  Newspaper,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  calculateOrderBreakdown,
  getBoardCompanies,
  getCurrentEventCard,
  getPortfolioSummary,
  getSectorAllocations,
  isOpeningPhase,
  type TradeSide,
} from '../domain/engine';
import {
  formatMoney,
  formatQuarterLabel,
  formatSignedMoney,
  formatWholeMoney,
} from '../domain/format';
import type { ActiveRunRecord } from '../storage/db';
import { CompanyCard } from '../components/CompanyCard';

interface TradingBoardScreenProps {
  run: ActiveRunRecord;
  isResolving: boolean;
  onBackToHub: () => void;
  onOpenTrade: (companyId: string, side: TradeSide) => void;
  onClearOrder: (companyId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onEndQuarter: () => Promise<void>;
}

const SECTOR_SWATCH_COLORS = [
  '#1B6B4E', // British Racing Green
  '#B8862B', // Warm Brass Gold
  '#355C7D', // Slate Navy
  '#C04438', // Terracotta Red
  '#6C5B7B', // Muted Plum
  '#4A7C59', // Sage Moss
] as const;

export function TradingBoardScreen({
  run,
  isResolving,
  onBackToHub,
  onOpenTrade,
  onClearOrder,
  onEndQuarter,
}: TradingBoardScreenProps) {
  const [recapExpanded, setRecapExpanded] = useState(true);
  const [blotterExpanded, setBlotterExpanded] = useState(false);

  const pack = run.frozenPackSnapshot;
  const { uiUnlocks } = pack;
  const { state } = run;

  const opening = isOpeningPhase(state);
  const summary = getPortfolioSummary(state);
  const companies = getBoardCompanies(state, pack);
  const companyById = new Map(companies.map((c) => [c.id, c]));
  const sectorAllocations = getSectorAllocations(state, pack, true);
  const hasEquityExposure = sectorAllocations.some((s) => !s.isCash);
  const currentEventCard = getCurrentEventCard(state, pack);
  const lastRecap =
    !opening && state.recapHistory.length > 0
      ? state.recapHistory[state.recapHistory.length - 1]
      : null;

  const queuedCount = state.queuedOrders.length;
  const sortedQueuedOrders = [...state.queuedOrders].sort((a, b) => {
    if (a.side === b.side) return a.companyId.localeCompare(b.companyId);
    return a.side === 'sell' ? -1 : 1;
  });
  const showBlotter = blotterExpanded && queuedCount > 0;
  const hasQueued = queuedCount > 0;
  const displayedHoldingsValue = hasQueued
    ? summary.projectedHoldingsValue
    : summary.holdingsValue;
  const netQueuedCashFlow = summary.availableCash - summary.cash;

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
        {/* Compact Portfolio Summary Bar + Live Sector Allocation */}
        <section aria-label="Portfolio Summary">
          <div className="bg-surface-card border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-body-sm text-on-surface-muted">
                  {hasQueued ? 'Cash After Queue' : 'Cash Available'}
                </span>
                <span className="font-mono text-mono-md text-on-surface tabular-nums">
                  {formatWholeMoney(summary.availableCash, state.currencySymbol)}
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-sm">
                <span className="font-body text-body-sm text-on-surface-muted">
                  {hasQueued ? 'Projected Holdings' : 'Holdings'}
                </span>
                <span className="font-mono text-mono-md text-on-surface tabular-nums">
                  {formatWholeMoney(displayedHoldingsValue, state.currencySymbol)}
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

            {hasQueued && summary.pendingFees > 0 && (
              <div className="font-body text-body-sm text-on-surface-muted pt-gutter-xs border-t border-outline flex items-center justify-between">
                <span>Est. trading fees on queued orders</span>
                <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                  -{formatMoney(summary.pendingFees, state.currencySymbol)}
                </span>
              </div>
            )}

            {hasEquityExposure && (
              <div className="pt-gutter-sm border-t border-outline flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm uppercase text-on-surface-muted">
                    {hasQueued ? 'Projected Sector Spread' : 'Sector Spread'}
                  </span>
                  <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                    {sectorAllocations.filter((s) => !s.isCash).length}{' '}
                    {sectorAllocations.filter((s) => !s.isCash).length === 1
                      ? 'sector'
                      : 'sectors'}
                  </span>
                </div>
                <div
                  className="h-2 w-full rounded-full overflow-hidden flex bg-surface-subtle"
                  role="img"
                  aria-label="Portfolio sector allocation"
                >
                  {sectorAllocations.map((slice, idx) => (
                    <div
                      key={slice.label}
                      style={{
                        width: `${slice.weightPct}%`,
                        backgroundColor: slice.isCash
                          ? '#CFC7B8'
                          : SECTOR_SWATCH_COLORS[
                              idx % SECTOR_SWATCH_COLORS.length
                            ],
                      }}
                      title={`${slice.label}: ${slice.weightPct.toFixed(1)}%`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs pt-gutter-xs">
                  {sectorAllocations.map((slice, idx) => (
                    <span
                      key={slice.label}
                      className="inline-flex items-center gap-1.5 font-body text-body-sm text-on-surface-muted"
                    >
                      <span
                        className="inline-block w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: slice.isCash
                            ? '#CFC7B8'
                            : SECTOR_SWATCH_COLORS[
                                idx % SECTOR_SWATCH_COLORS.length
                              ],
                        }}
                        aria-hidden="true"
                      />
                      <span>
                        {slice.label}{' '}
                        <strong className="font-mono text-on-surface tabular-nums">
                          {Math.round(slice.weightPct)}%
                        </strong>
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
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

      {/* Sticky Bottom Action Bar + Collapsible Order Blotter */}
      <footer className="sticky bottom-0 z-20 bg-surface-card border-t border-outline">
        {showBlotter && (
          <div
            id="queued-orders-blotter"
            className="bg-surface-subtle border-b border-outline"
          >
            <div className="max-w-2xl mx-auto px-page-margin py-gutter-md flex flex-col gap-gutter-sm max-h-60 overflow-y-auto">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm uppercase text-on-surface-muted">
                  Order Blotter · Sells execute before buys
                </span>
                <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                  Net cash:{' '}
                  {formatSignedMoney(
                    Math.round(netQueuedCashFlow),
                    state.currencySymbol,
                    0,
                  )}
                </span>
              </div>

              <ul className="flex flex-col gap-gutter-xs">
                {sortedQueuedOrders.map((order) => {
                  const company = companyById.get(order.companyId);
                  if (!company) return null;
                  const breakdown = calculateOrderBreakdown(
                    state,
                    order.companyId,
                    order.side,
                    order.quantity,
                  );
                  const isBuy = order.side === 'buy';
                  return (
                    <li
                      key={order.companyId}
                      className="bg-surface-card border border-outline rounded-[8px] px-gutter-md py-gutter-xs flex items-center justify-between gap-gutter-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenTrade(order.companyId, order.side)}
                        className="flex-1 min-h-11 flex items-center justify-between gap-gutter-sm text-left"
                      >
                        <div className="flex items-center gap-gutter-sm min-w-0">
                          <span
                            className={`shrink-0 px-gutter-sm py-0.5 rounded-full font-label text-label-sm uppercase ${
                              isBuy
                                ? 'bg-primary-container text-on-primary-container'
                                : 'bg-error-container text-on-error-container'
                            }`}
                          >
                            {isBuy ? 'Buy' : 'Sell'}
                          </span>
                          <span className="font-body text-body-sm text-on-surface truncate">
                            {company.name}
                          </span>
                        </div>
                        <span className="font-mono text-mono-sm text-on-surface tabular-nums shrink-0">
                          {order.quantity} ×{' '}
                          {formatMoney(company.price, state.currencySymbol)} ={' '}
                          <strong>
                            {formatMoney(
                              breakdown.netTotal,
                              state.currencySymbol,
                            )}
                          </strong>
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-label={`Remove queued ${order.side} order for ${company.name}`}
                        onClick={() => void onClearOrder(order.companyId)}
                        className="shrink-0 inline-flex items-center justify-center min-w-9 min-h-9 rounded-[8px] text-on-surface-muted hover:text-error hover:bg-error-container transition-colors duration-120 ease-state-change"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        <div className="max-w-2xl mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
          {queuedCount > 0 ? (
            <button
              type="button"
              aria-expanded={showBlotter}
              aria-controls="queued-orders-blotter"
              onClick={() => setBlotterExpanded((v) => !v)}
              className="flex flex-col items-start text-left min-h-11 justify-center rounded-[8px] px-gutter-xs -mx-gutter-xs hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
            >
              <span className="font-label text-label-sm uppercase text-on-surface-muted">
                {opening ? 'Opening Allocation' : 'Quarter Actions'}
              </span>
              <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-primary">
                <span>
                  {queuedCount} {queuedCount === 1 ? 'trade' : 'trades'} queued
                </span>
                {showBlotter ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
            </button>
          ) : (
            <div className="flex flex-col">
              <span className="font-label text-label-sm uppercase text-on-surface-muted">
                {opening ? 'Opening Allocation' : 'Quarter Actions'}
              </span>
              <span className="font-label text-label-lg text-on-surface">
                No trades queued
              </span>
            </div>
          )}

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

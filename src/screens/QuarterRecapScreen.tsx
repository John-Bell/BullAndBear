import { useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Newspaper,
  Wallet,
} from 'lucide-react';
import {
  getPortfolioSummary,
  roundMoney,
  type QuarterRecap,
} from '../domain/engine';
import {
  formatMoney,
  formatQuarterLabel,
  formatShares,
  formatSignedMoney,
  formatSignedPct,
  formatWholeMoney,
} from '../domain/format';
import type { ActiveRunRecord } from '../storage/db';

interface QuarterRecapScreenProps {
  run: ActiveRunRecord;
  recap: QuarterRecap;
  onProceed: () => Promise<void>;
}

export function QuarterRecapScreen({
  run,
  recap,
  onProceed,
}: QuarterRecapScreenProps) {
  const firstMoverId = recap.companyMovers[0]?.companyId ?? null;
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    firstMoverId ? { [firstMoverId]: true } : {},
  );
  const [isProceeding, setIsProceeding] = useState(false);

  const isCompleted = run.state.status === 'completed';
  const summary = getPortfolioSummary(run.state);
  const currency = run.state.currencySymbol;

  const toggleLesson = (companyId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [companyId]: !prev[companyId],
    }));
  };

  const handleProceed = async () => {
    if (isProceeding) return;
    setIsProceeding(true);
    await onProceed();
    setIsProceeding(false);
  };

  const dividendDecimals =
    Math.abs(recap.dividendsCollected % 1) < 0.005 ? 0 : 2;
  const interestCollected = recap.cashInterestCollected ?? 0;
  const interestDecimals = Math.abs(interestCollected % 1) < 0.005 ? 0 : 2;
  const feesPaid = recap.totalFeesPaid ?? 0;
  const feeDecimals = Math.abs(feesPaid % 1) < 0.005 ? 0 : 2;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-surface border-b border-outline">
        <div className="max-w-2xl mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <Newspaper className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <h1 className="font-headline text-headline-lg text-on-surface">
              {isCompleted
                ? `${formatQuarterLabel(recap.quarter)} Final Results`
                : `${formatQuarterLabel(recap.quarter)} Results`}
            </h1>
          </div>
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {formatQuarterLabel(recap.quarter)}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-xl pb-gutter-xl">
        {/* Newspaper-style Event Card */}
        <section aria-label="Quarter Market Dispatch">
          <article className="bg-surface-card border border-outline-strong rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
            <header className="flex items-center justify-between gap-gutter-sm border-b border-outline pb-gutter-sm">
              <span className="font-label text-label-sm uppercase text-on-surface-muted">
                Market Gazette · {formatQuarterLabel(recap.quarter)}
              </span>
              <span className="font-label text-label-sm uppercase text-primary">
                {recap.eventCard.category}
              </span>
            </header>
            <h2 className="font-headline text-headline-md text-on-surface text-balance">
              {recap.eventCard.headline}
            </h2>
            <p className="font-body text-body-md text-on-surface-muted text-pretty">
              {recap.eventCard.summary}
            </p>
            <div className="mt-gutter-xs pt-gutter-sm border-t border-outline">
              <p className="font-body text-body-sm text-on-surface text-pretty">
                <strong className="font-label text-secondary">Takeaway:</strong>{' '}
                {recap.eventCard.whyItMoved}
              </p>
            </div>
          </article>
        </section>

        {/* Performance Comparison Card */}
        <section
          aria-labelledby="performance-heading"
          className="flex flex-col gap-gutter-sm"
        >
          <h2
            id="performance-heading"
            className="font-headline text-headline-sm text-on-surface"
          >
            Performance Comparison
          </h2>
          <article className="bg-surface-card border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Your Portfolio
                </span>
                <span
                  className={`font-mono text-mono-lg tabular-nums ${
                    recap.portfolioReturnPct >= 0
                      ? 'text-primary'
                      : 'text-error'
                  }`}
                >
                  {formatSignedPct(recap.portfolioReturnPct)}
                </span>
                <span className="font-body text-body-sm text-on-surface-muted">
                  {formatWholeMoney(recap.portfolioValueAfter, currency)} total
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-md">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Passive Market Index
                </span>
                <span className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {formatSignedPct(recap.indexReturnPct)}
                </span>
                <span className="font-body text-body-sm text-on-surface-muted">
                  {formatWholeMoney(recap.indexValueAfter, currency)} benchmark
                </span>
              </div>
            </div>

            <div className="pt-gutter-md border-t border-outline flex flex-wrap items-center gap-gutter-sm">
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container border border-outline font-label text-label-md"
              >
                <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Dividends Collected:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatSignedMoney(
                      recap.dividendsCollected,
                      currency,
                      dividendDecimals,
                    )}
                  </strong>
                </span>
              </span>

              {interestCollected > 0 && (
                <span
                  role="status"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container border border-outline font-label text-label-md"
                >
                  <span>
                    Cash Interest:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatSignedMoney(
                        interestCollected,
                        currency,
                        interestDecimals,
                      )}
                    </strong>
                  </span>
                </span>
              )}

              {feesPaid > 0 && (
                <span
                  role="status"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-surface-subtle text-on-surface-muted border border-outline font-label text-label-md"
                >
                  <span>
                    Trading Fees:{' '}
                    <strong className="font-mono tabular-nums text-on-surface">
                      -{formatMoney(feesPaid, currency, feeDecimals)}
                    </strong>
                  </span>
                </span>
              )}
            </div>
          </article>
        </section>

        {/* Executed Trade Confirmations */}
        {recap.executedOrders.length > 0 && (
          <section
            aria-labelledby="executed-trades-heading"
            className="flex flex-col gap-gutter-sm"
          >
            <div className="flex items-baseline justify-between gap-gutter-sm">
              <h2
                id="executed-trades-heading"
                className="font-headline text-headline-sm text-on-surface"
              >
                Executed Trades
              </h2>
              <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                {recap.executedOrders.length}{' '}
                {recap.executedOrders.length === 1 ? 'fill' : 'fills'}
              </span>
            </div>

            <article className="bg-surface-card border border-outline rounded-md divide-y divide-outline">
              {recap.executedOrders.map((order, idx) => {
                const isBuy = order.side === 'buy';
                const signedCash = isBuy ? -order.totalAmount : order.totalAmount;
                return (
                  <div
                    key={`${order.companyId}-${order.side}-${idx}`}
                    className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col gap-gutter-xs min-w-0">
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
                        <span className="font-headline text-headline-sm text-on-surface truncate">
                          {order.companyName}
                        </span>
                      </div>
                      <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        {formatShares(order.quantity)} @{' '}
                        {formatMoney(order.executionPrice, currency)}
                        {order.fee > 0 &&
                          ` · Fee ${formatMoney(order.fee, currency)}`}
                      </span>
                    </div>

                    <span
                      className={`font-mono text-mono-md tabular-nums shrink-0 ${
                        isBuy ? 'text-on-surface' : 'text-primary'
                      }`}
                    >
                      {formatSignedMoney(signedCash, currency, 2)}
                    </span>
                  </div>
                );
              })}
            </article>
          </section>
        )}

        {/* Chapter Completed Banner (Final Quarter Only) */}
        {isCompleted && (
          <section aria-labelledby="chapter-complete-heading">
            <article className="bg-primary-container border border-primary/40 rounded-md p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center gap-gutter-sm">
                <Award
                  className="w-5 h-5 text-primary shrink-0"
                  aria-hidden="true"
                />
                <h2
                  id="chapter-complete-heading"
                  className="font-headline text-headline-sm text-on-primary-container"
                >
                  Chapter Complete — {run.frozenPackSnapshot.title}
                </h2>
              </header>

              <div className="grid grid-cols-2 gap-gutter-md bg-surface-card border border-outline rounded-[8px] p-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Final Net Worth
                  </span>
                  <span className="font-mono text-mono-md text-on-surface tabular-nums">
                    {formatWholeMoney(summary.totalValue, currency)}
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-md">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    vs Total Return Index
                  </span>
                  <span
                    className={`font-mono text-mono-md tabular-nums ${
                      summary.beatIndexPct >= 0 ? 'text-primary' : 'text-error'
                    }`}
                  >
                    {formatSignedPct(summary.beatIndexPct)}
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-outline">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Max Drawdown
                  </span>
                  <span
                    className={`font-mono text-mono-md tabular-nums ${
                      summary.maxDrawdownPct < 0
                        ? 'text-error'
                        : 'text-on-surface'
                    }`}
                  >
                    {formatSignedPct(summary.maxDrawdownPct)}
                  </span>
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Index: {formatSignedPct(summary.indexMaxDrawdownPct)}
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-l border-outline pl-gutter-md">
                  <span className="font-body text-body-sm text-on-surface-muted">
                    Total Dividends
                  </span>
                  <span className="font-mono text-mono-md text-secondary tabular-nums">
                    {formatWholeMoney(
                      run.state.totalDividendsCollected,
                      currency,
                    )}
                  </span>
                </div>
              </div>

              {run.frozenPackSnapshot.conceptsUnlocked.length > 0 && (
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span className="font-label text-label-sm uppercase text-on-primary-container mr-1">
                    Unlocked:
                  </span>
                  {run.frozenPackSnapshot.conceptsUnlocked.map((concept) => (
                    <span
                      key={concept}
                      className="inline-flex items-center px-gutter-md py-gutter-xs rounded-full bg-surface-card border border-outline font-label text-label-sm text-on-surface"
                    >
                      {concept}
                    </span>
                  ))}
                </div>
              )}
            </article>
          </section>
        )}

        {/* Expandable "Why did that move?" Lesson Cards */}
        <section
          aria-labelledby="lessons-heading"
          className="flex flex-col gap-gutter-md"
        >
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <h2
              id="lessons-heading"
              className="font-headline text-headline-sm text-on-surface"
            >
              Why did that move?
            </h2>
            <span className="font-body text-body-sm text-on-surface-muted">
              Tap a card to inspect
            </span>
          </div>

          <div className="grid grid-cols-1 gap-gutter-md">
            {recap.companyMovers.map((mover) => {
              const isExpanded = Boolean(expandedIds[mover.companyId]);
              const isGain = mover.priceChangePct >= 0;
              const panelId = `lesson-${mover.companyId}`;
              const isHeld = mover.sharesHeld > 0;
              const pricePnl =
                mover.pricePnl ??
                roundMoney(
                  (mover.newPrice - mover.previousPrice) * mover.sharesHeld,
                );
              const totalPnl =
                mover.totalPnl ?? roundMoney(pricePnl + mover.dividendPaid);
              const totalPnlDecimals = Math.abs(totalPnl % 1) < 0.005 ? 0 : 2;

              return (
                <article
                  key={mover.companyId}
                  className={`bg-surface-card border border-outline rounded-md overflow-hidden ${
                    isHeld
                      ? totalPnl >= 0
                        ? 'border-l-4 border-l-primary'
                        : 'border-l-4 border-l-error'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() => toggleLesson(mover.companyId)}
                    className="w-full min-h-11 p-gutter-lg flex items-center justify-between gap-gutter-sm text-left hover:bg-surface-subtle transition-colors duration-120 ease-state-change"
                  >
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <h3 className="font-headline text-headline-sm text-on-surface">
                          {mover.companyName}
                        </h3>
                        <span
                          className={`font-mono text-mono-md tabular-nums ${
                            isGain ? 'text-primary' : 'text-error'
                          }`}
                        >
                          {formatSignedPct(mover.priceChangePct)}
                        </span>
                      </div>
                      {isHeld && (
                        <div className="flex flex-wrap items-center gap-gutter-sm">
                          <span className="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-surface-subtle border border-outline font-label text-label-sm text-on-surface-muted tabular-nums">
                            Held · {formatShares(mover.sharesHeld)}
                          </span>
                          <span
                            className={`font-mono text-mono-sm tabular-nums ${
                              totalPnl > 0
                                ? 'text-primary'
                                : totalPnl < 0
                                  ? 'text-error'
                                  : 'text-on-surface-muted'
                            }`}
                          >
                            Your P&amp;L:{' '}
                            {formatSignedMoney(
                              totalPnl,
                              currency,
                              totalPnlDecimals,
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                    {isExpanded ? (
                      <ChevronUp
                        className="w-5 h-5 text-on-surface-muted shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className="w-5 h-5 text-on-surface-muted shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {isExpanded && (
                    <div
                      id={panelId}
                      className="px-gutter-lg pb-gutter-lg pt-gutter-md border-t border-outline bg-surface-subtle flex flex-col gap-gutter-sm"
                    >
                      <p className="font-body text-body-md text-on-surface text-pretty">
                        {mover.whyItMoved}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs font-mono text-mono-sm text-on-surface-muted tabular-nums">
                        <span>
                          {formatMoney(mover.previousPrice, currency)} →{' '}
                          {formatMoney(mover.newPrice, currency)}
                        </span>
                        {isHeld && (
                          <span
                            className={
                              pricePnl >= 0 ? 'text-primary' : 'text-error'
                            }
                          >
                            Price P&amp;L:{' '}
                            {formatSignedMoney(pricePnl, currency, 2)}
                          </span>
                        )}
                        {mover.dividendPaid > 0 && (
                          <span className="text-secondary">
                            Dividend: +
                            {formatMoney(mover.dividendPaid, currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Bottom Primary Button */}
      <footer className="sticky bottom-0 z-20 bg-surface-card border-t border-outline">
        <div className="max-w-2xl mx-auto px-page-margin py-gutter-md">
          <button
            type="button"
            disabled={isProceeding}
            onClick={() => void handleProceed()}
            className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-xl py-gutter-sm rounded-[8px] bg-primary text-on-primary font-label text-label-lg transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <span>
              {isCompleted
                ? 'Finish Chapter & View Dossier →'
                : `Trade ${formatQuarterLabel(recap.quarter)} →`}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}

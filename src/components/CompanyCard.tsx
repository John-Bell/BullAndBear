import { Clock } from 'lucide-react';
import type { CompanyBoardView } from '../domain/engine';
import type { UiUnlocks } from '../domain/schema';
import {
  formatMoney,
  formatShares,
  formatSignedMoney,
  formatSignedPct,
  formatWholeMoney,
} from '../domain/format';
import { PriceSparkline } from './PriceSparkline';

interface CompanyCardProps {
  company: CompanyBoardView;
  currencySymbol: string;
  uiUnlocks: UiUnlocks;
  onBuy: (companyId: string) => void;
  onSell: (companyId: string) => void;
}

export function CompanyCard({
  company,
  currencySymbol,
  uiUnlocks,
  onBuy,
  onSell,
}: CompanyCardProps) {
  const isPositiveChange =
    company.lastChangePct !== null && company.lastChangePct >= 0;
  const isRichPE = company.peRatio !== undefined && company.peRatio >= 30;
  const queued = company.queuedOrder;

  return (
    <article className="bg-surface-card border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md">
      <header className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h2 className="font-headline text-headline-sm text-on-surface">
            {company.name}
          </h2>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-surface-subtle text-on-surface border border-outline font-label text-label-sm">
              {company.sector}
            </span>

            {company.quarterlyDividend > 0 ? (
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container border border-outline font-label text-label-sm tabular-nums">
                {formatMoney(company.quarterlyDividend, currencySymbol)}/qtr ·{' '}
                {company.annualDividendYieldPct.toFixed(1)}%
              </span>
            ) : (
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-surface-subtle text-on-surface-muted border border-outline font-label text-label-sm">
                No dividend
              </span>
            )}

            {uiUnlocks.showPE && company.peRatio !== undefined && (
              <span
                className={
                  isRichPE
                    ? 'inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-error-container text-on-error-container font-mono text-label-sm tabular-nums'
                    : 'inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-surface-subtle text-on-surface border border-outline font-mono text-label-sm tabular-nums'
                }
              >
                P/E {Math.round(company.peRatio)}x
              </span>
            )}

            {queued && (
              <button
                type="button"
                onClick={() =>
                  queued.side === 'buy' ? onBuy(company.id) : onSell(company.id)
                }
                className={
                  queued.side === 'buy'
                    ? 'inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container border border-outline font-label text-label-sm hover:opacity-90 transition-opacity'
                    : 'inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-error-container text-on-error-container border border-outline font-label text-label-sm hover:opacity-90 transition-opacity'
                }
              >
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {queued.side === 'buy' ? '+' : '-'}
                  {queued.quantity}{' '}
                  {queued.quantity === 1 ? 'share' : 'shares'} queued
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-gutter-xs shrink-0">
          <div className="flex flex-col items-end">
            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {formatMoney(company.price, currencySymbol)}
            </span>
            {company.lastChangePct !== null ? (
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  isPositiveChange ? 'text-primary' : 'text-error'
                }`}
              >
                {formatSignedPct(company.lastChangePct)}
              </span>
            ) : (
              <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                Opening
              </span>
            )}
          </div>
          {company.priceHistory.length >= 2 && (
            <PriceSparkline prices={company.priceHistory} />
          )}
        </div>
      </header>

      <div className="bg-surface-subtle border border-outline rounded-[8px] p-gutter-md">
        <p className="font-body text-body-md text-on-surface text-pretty">
          {company.reportText}
        </p>
      </div>

      <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <span className="font-body text-body-sm text-on-surface-muted">
            You own:{' '}
            <strong className="font-mono text-on-surface tabular-nums">
              {formatShares(company.sharesOwned)}
            </strong>
            {company.sharesOwned > 0 && (
              <>
                {' · '}
                <span className="font-mono text-on-surface tabular-nums">
                  {formatWholeMoney(company.positionValue, currencySymbol)}
                </span>{' '}
                <span className="font-mono tabular-nums">
                  ({company.portfolioWeightPct.toFixed(1)}%)
                </span>
              </>
            )}
          </span>
          {company.sharesOwned > 0 &&
            company.avgCostBasis !== null &&
            company.unrealizedPnl !== null &&
            company.unrealizedPnlPct !== null && (
              <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                Avg{' '}
                <span className="font-mono text-on-surface">
                  {formatMoney(company.avgCostBasis, currencySymbol)}
                </span>
                {' · '}
                <span
                  className={`font-mono ${
                    company.unrealizedPnl > 0
                      ? 'text-primary'
                      : company.unrealizedPnl < 0
                        ? 'text-error'
                        : 'text-on-surface-muted'
                  }`}
                >
                  {formatSignedMoney(
                    Math.round(company.unrealizedPnl),
                    currencySymbol,
                    0,
                  )}{' '}
                  ({formatSignedPct(company.unrealizedPnlPct)})
                </span>
              </span>
            )}
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            disabled={company.sharesOwned <= 0}
            onClick={() => onSell(company.id)}
            className="inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md transition-colors duration-120 ease-state-change hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Sell
          </button>
          <button
            type="button"
            onClick={() => onBuy(company.id)}
            className="inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-primary text-on-primary font-label text-label-md transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Buy
          </button>
        </div>
      </footer>
    </article>
  );
}

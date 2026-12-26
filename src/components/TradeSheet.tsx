import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import {
  calculateOrderBreakdown,
  getAvailableCash,
  getMaxBuyQuantity,
  getMaxSellQuantity,
  getProjectedCash,
  roundMoney,
  type CompanyBoardView,
  type GameRunState,
  type TradeSide,
} from '../domain/engine';
import { formatMoney, formatShares } from '../domain/format';

interface TradeSheetProps {
  company: CompanyBoardView;
  side: TradeSide;
  runState: GameRunState;
  onClose: () => void;
  onConfirm: (quantity: number) => Promise<{ ok: true } | { ok: false; error: string }>;
  onRemoveExisting: () => Promise<{ ok: true } | { ok: false; error: string }>;
}

const DIRECT_PRESETS = [1, 5, 10] as const;

export function TradeSheet({
  company,
  side,
  runState,
  onClose,
  onConfirm,
  onRemoveExisting,
}: TradeSheetProps) {
  const isBuy = side === 'buy';
  const availableCash = isBuy
    ? getAvailableCash(runState, company.id)
    : getAvailableCash(runState);
  const baseProjectedCash = getProjectedCash(runState, company.id);
  const maxQty = isBuy
    ? getMaxBuyQuantity(runState, company.id, true)
    : getMaxSellQuantity(runState, company.id, true);

  const existingSameSide =
    company.queuedOrder?.side === side ? company.queuedOrder.quantity : null;

  const initialQty =
    maxQty <= 0
      ? 0
      : existingSameSide !== null
        ? Math.min(existingSameSide, maxQty)
        : Math.min(10, maxQty);

  const [quantity, setQuantity] = useState<number>(initialQty);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const breakdown = calculateOrderBreakdown(runState, company.id, side, quantity);
  const orderTotal = breakdown.netTotal;
  const cashAfterTrade = roundMoney(
    baseProjectedCash + breakdown.netCashImpact,
  );

  const handleDirectPreset = (preset: number | 'max') => {
    setErrorMessage(null);
    if (maxQty <= 0) return;
    if (preset === 'max') {
      setQuantity(maxQty);
    } else {
      setQuantity(Math.min(preset, maxQty));
    }
  };

  const handleSubmit = async () => {
    if (quantity <= 0 || quantity > maxQty || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    const res = await onConfirm(quantity);
    setIsSubmitting(false);
    if (!res.ok) {
      setErrorMessage(res.error);
    }
  };

  const handleRemoveExisting = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    const res = await onRemoveExisting();
    setIsSubmitting(false);
    if (!res.ok) {
      setErrorMessage(res.error);
    }
  };

  const activePillClass = isBuy
    ? 'bg-primary-container border-primary text-on-primary-container'
    : 'bg-error-container border-error text-on-error-container';
  const inactivePillClass =
    'bg-surface-subtle border-outline text-on-surface hover:border-outline-strong';

  const ctaVerb = existingSameSide !== null ? 'Update' : 'Queue';
  const sideLabel = isBuy ? 'Buy' : 'Sell';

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
        aria-labelledby="trade-sheet-title"
        className="animate-surface-enter w-full max-w-md bg-surface-card border border-outline rounded-t-lg md:rounded-md p-gutter-xl flex flex-col gap-gutter-lg"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2
              id="trade-sheet-title"
              className="font-headline text-headline-md text-on-surface"
            >
              {sideLabel} {company.name}
            </h2>
            <div className="flex items-center gap-gutter-sm">
              <span className="font-body text-body-sm text-on-surface-muted">
                Current share price
              </span>
              <span
                className={`font-mono text-mono-md tabular-nums ${
                  isBuy ? 'text-primary' : 'text-error'
                }`}
              >
                {formatMoney(company.price, runState.currencySymbol)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade sheet"
            className="shrink-0 inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Current Position Strip */}
        <div className="bg-surface-subtle border border-outline rounded-md p-gutter-md grid grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-body text-body-sm text-on-surface-muted">
              You own
            </span>
            <span className="font-mono text-mono-md text-on-surface tabular-nums">
              {formatShares(company.sharesOwned)}
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs border-l border-outline pl-gutter-md">
            <span className="font-body text-body-sm text-on-surface-muted">
              Cash available
            </span>
            <span className="font-mono text-mono-md text-on-surface tabular-nums">
              {formatMoney(availableCash, runState.currencySymbol)}
            </span>
          </div>
        </div>

        {/* Quantity Stepper + Direct Preset Pills */}
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <span className="font-label text-label-md text-on-surface">
              Quantity
            </span>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                aria-label="Decrease share quantity"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline-strong text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-mono-lg text-on-surface tabular-nums min-w-28 text-center">
                {formatShares(quantity)}
              </span>
              <button
                type="button"
                aria-label="Increase share quantity"
                disabled={quantity >= maxQty}
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline-strong text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-gutter-sm">
            {DIRECT_PRESETS.map((preset) => {
              const disabled = maxQty < preset;
              const isSelected = !disabled && quantity === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleDirectPreset(preset)}
                  className={`min-h-11 px-gutter-sm rounded-full border font-mono text-mono-sm transition-colors duration-120 ease-state-change disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected ? activePillClass : inactivePillClass
                  }`}
                >
                  {preset}
                </button>
              );
            })}
            <button
              type="button"
              disabled={maxQty <= 0}
              onClick={() => handleDirectPreset('max')}
              className={`min-h-11 px-gutter-sm rounded-full border font-label text-label-md transition-colors duration-120 ease-state-change disabled:opacity-40 disabled:cursor-not-allowed ${
                maxQty > 0 && quantity === maxQty
                  ? activePillClass
                  : inactivePillClass
              }`}
            >
              Max
            </button>
          </div>
        </div>

        {/* Live Calculation Summary */}
        <div className="bg-surface-subtle border border-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          {breakdown.feeBps > 0 && (
            <>
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Shares Subtotal
                </span>
                <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                  {formatMoney(breakdown.grossAmount, runState.currencySymbol)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-on-surface-muted">
                  Trading Fee ({(breakdown.feeBps / 100).toFixed(2)}%)
                </span>
                <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                  {isBuy ? '+' : '-'}
                  {formatMoney(breakdown.fee, runState.currencySymbol)}
                </span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-body-md text-on-surface-muted">
              {breakdown.feeBps > 0
                ? isBuy
                  ? 'Total Cost'
                  : 'Net Proceeds'
                : 'Order Total'}
            </span>
            <span className="font-mono text-mono-md text-on-surface tabular-nums">
              {formatMoney(orderTotal, runState.currencySymbol)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline">
            <span className="font-body text-body-md text-on-surface-muted">
              Cash After Trade
            </span>
            <span
              className={`font-mono text-mono-md tabular-nums ${
                cashAfterTrade < 0
                  ? 'text-error'
                  : isBuy
                    ? 'text-primary'
                    : 'text-on-surface'
              }`}
            >
              {formatMoney(cashAfterTrade, runState.currencySymbol)}
            </span>
          </div>
        </div>

        {maxQty <= 0 && (
          <p
            role="alert"
            className="font-body text-body-sm text-on-error-container bg-error-container border border-outline rounded-[8px] p-gutter-md"
          >
            {isBuy
              ? 'Not enough available cash to buy 1 share at the current price.'
              : 'You do not currently own any shares of this company to sell.'}
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="font-body text-body-sm text-on-error-container bg-error-container border border-outline rounded-[8px] p-gutter-md"
          >
            {errorMessage}
          </p>
        )}

        {/* Primary CTA */}
        <footer className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            disabled={quantity <= 0 || maxQty <= 0 || isSubmitting}
            onClick={handleSubmit}
            className={`w-full inline-flex items-center justify-center min-h-11 px-gutter-lg py-gutter-sm rounded-[8px] font-label text-label-lg transition-opacity duration-120 ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed ${
              isBuy
                ? 'bg-primary text-on-primary focus-visible:ring-primary'
                : 'bg-error text-on-error focus-visible:ring-error'
            }`}
          >
            {ctaVerb} {sideLabel} Order ({formatShares(quantity)})
          </button>

          {company.queuedOrder && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleRemoveExisting()}
              className="w-full inline-flex items-center justify-center min-h-11 px-gutter-lg rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md hover:bg-surface-subtle transition-colors duration-120 ease-state-change disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Remove Queued{' '}
              {company.queuedOrder.side === 'buy' ? 'Buy' : 'Sell'} Order
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}

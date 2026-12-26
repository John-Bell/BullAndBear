import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import {
  calculateOrderBreakdown,
  getAvailableCash,
  getMaxBuyQuantity,
  getMaxSellQuantity,
  getPortfolioSummary,
  getProjectedCash,
  roundMoney,
  roundPct,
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

const BUY_PCT_PRESETS = [
  { label: '10%', pct: 0.1 },
  { label: '25%', pct: 0.25 },
  { label: '50%', pct: 0.5 },
] as const;

const SELL_PCT_PRESETS = [
  { label: '25%', pct: 0.25 },
  { label: '50%', pct: 0.5 },
  { label: '75%', pct: 0.75 },
] as const;

function computeBuyQtyForBudget(
  runState: GameRunState,
  companyId: string,
  price: number,
  budget: number,
  maxQty: number,
): number {
  if (maxQty <= 0 || price <= 0 || budget <= 0) return 0;
  const buyFeeBps = Math.max(0, runState.buyFeeBps ?? 0);
  let qty = Math.floor(
    (budget + 1e-9) / (price * (1 + buyFeeBps / 10_000)),
  );
  qty = Math.min(qty, maxQty);
  while (
    qty > 0 &&
    calculateOrderBreakdown(runState, companyId, 'buy', qty).netTotal >
      budget + 1e-9
  ) {
    qty -= 1;
  }
  while (
    qty < maxQty &&
    calculateOrderBreakdown(runState, companyId, 'buy', qty + 1).netTotal <=
      budget + 1e-9
  ) {
    qty += 1;
  }
  return Math.max(0, Math.min(qty, maxQty));
}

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
  const portfolioSummary = getPortfolioSummary(runState);

  const existingSameSide =
    company.queuedOrder?.side === side ? company.queuedOrder.quantity : null;

  const defaultBuyQty =
    maxQty <= 0
      ? 0
      : Math.max(
          1,
          computeBuyQtyForBudget(
            runState,
            company.id,
            company.price,
            availableCash * 0.1,
            maxQty,
          ),
        );
  const defaultSellQty =
    maxQty <= 0 ? 0 : Math.max(1, Math.round(maxQty * 0.5));

  const initialQty =
    maxQty <= 0
      ? 0
      : existingSameSide !== null
        ? Math.min(existingSameSide, maxQty)
        : isBuy
          ? defaultBuyQty
          : defaultSellQty;

  const [quantity, setQuantity] = useState<number>(initialQty);
  const [inputValue, setInputValue] = useState<string>(String(initialQty));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const applyQuantity = (nextQty: number) => {
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(nextQty)));
    setQuantity(clamped);
    setInputValue(String(clamped));
    setErrorMessage(null);
  };

  const handleInputChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    setErrorMessage(null);
    if (digitsOnly === '') {
      setInputValue('');
      setQuantity(0);
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(maxQty, parsed);
    setQuantity(clamped);
    setInputValue(String(clamped));
  };

  const handleInputBlur = () => {
    setInputValue(String(quantity));
  };

  const breakdown = calculateOrderBreakdown(runState, company.id, side, quantity);
  const orderTotal = breakdown.netTotal;
  const cashAfterTrade = roundMoney(
    baseProjectedCash + breakdown.netCashImpact,
  );
  const resultingShares = isBuy
    ? company.sharesOwned + quantity
    : Math.max(0, company.sharesOwned - quantity);
  const resultingPositionValue = roundMoney(resultingShares * company.price);
  const resultingWeightPct =
    portfolioSummary.totalValue > 0 && resultingPositionValue > 0
      ? roundPct((resultingPositionValue / portfolioSummary.totalValue) * 100)
      : 0;

  const presetItems = isBuy
    ? [
        ...BUY_PCT_PRESETS.map((p) => ({
          label: p.label,
          qty: computeBuyQtyForBudget(
            runState,
            company.id,
            company.price,
            availableCash * p.pct,
            maxQty,
          ),
        })),
        { label: 'Max', qty: maxQty },
      ]
    : [
        ...SELL_PCT_PRESETS.map((p) => ({
          label: p.label,
          qty:
            maxQty > 0
              ? Math.min(maxQty, Math.max(1, Math.round(maxQty * p.pct)))
              : 0,
        })),
        { label: 'All', qty: maxQty },
      ];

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

        {/* Quantity Stepper + Direct Input + Percentage Preset Pills */}
        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <label
              htmlFor="trade-quantity-input"
              className="font-label text-label-md text-on-surface"
            >
              Quantity
            </label>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                aria-label="Decrease share quantity"
                disabled={quantity <= 1}
                onClick={() => applyQuantity(Math.max(1, quantity - 1))}
                className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline-strong text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <input
                id="trade-quantity-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label="Share quantity"
                disabled={maxQty <= 0}
                value={inputValue}
                onChange={(e) => handleInputChange(e.target.value)}
                onBlur={handleInputBlur}
                className="w-24 min-h-11 px-gutter-sm rounded-[8px] bg-surface-card border border-outline-strong text-center font-mono text-mono-lg text-on-surface tabular-nums focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-45"
              />
              <button
                type="button"
                aria-label="Increase share quantity"
                disabled={quantity >= maxQty}
                onClick={() => applyQuantity(Math.min(maxQty, quantity + 1))}
                className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-[8px] bg-surface-card border border-outline-strong text-on-surface hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-body text-body-sm text-on-surface-muted">
              {isBuy ? 'Quick size (% of available cash)' : 'Quick size (% of holding)'}
            </span>
            <div className="grid grid-cols-4 gap-gutter-sm">
              {presetItems.map((preset) => {
                const disabled = maxQty <= 0 || preset.qty <= 0;
                const isSelected = !disabled && quantity === preset.qty;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={disabled}
                    onClick={() => applyQuantity(preset.qty)}
                    className={`min-h-11 px-gutter-sm rounded-full border font-label text-label-md transition-colors duration-120 ease-state-change disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected ? activePillClass : inactivePillClass
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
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
              Position After Trade
            </span>
            <span className="font-mono text-mono-sm text-on-surface tabular-nums">
              {formatShares(resultingShares)} · {resultingWeightPct.toFixed(1)}%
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

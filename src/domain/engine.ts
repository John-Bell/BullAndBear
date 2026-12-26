import type {
  ChapterPack,
  EventCard,
  MacroSnapshot,
  QuarterDeckCard,
} from './schema';

export const MIN_SHARE_PRICE = 0.5;

export type TradeSide = 'buy' | 'sell';

export interface QueuedOrder {
  companyId: string;
  side: TradeSide;
  quantity: number;
}

export interface ExecutedOrder {
  companyId: string;
  companyName: string;
  side: TradeSide;
  quantity: number;
  executionPrice: number;
  fee: number;
  totalAmount: number;
}

export interface OrderBreakdown {
  grossAmount: number;
  fee: number;
  feeBps: number;
  netCashImpact: number;
  netTotal: number;
}

export interface CompanyMoverRecap {
  companyId: string;
  companyName: string;
  sector: string;
  previousPrice: number;
  newPrice: number;
  priceChangePct: number;
  dividendPaid: number;
  sharesHeld: number;
  pricePnl?: number;
  totalPnl?: number;
  whyItMoved: string;
}

export interface QuarterRecap {
  quarter: number;
  eventCard: EventCard;
  portfolioValueBefore: number;
  portfolioValueAfter: number;
  portfolioReturnPct: number;
  indexValueBefore: number;
  indexValueAfter: number;
  indexReturnPct: number;
  dividendsCollected: number;
  cashInterestCollected: number;
  totalFeesPaid: number;
  executedOrders: ExecutedOrder[];
  companyMovers: CompanyMoverRecap[];
  recapBannerLine: string;
}

export interface IndexBenchmarkState {
  holdings: Record<string, number>;
  cash: number;
}

export interface GameRunState {
  runId: string;
  packId: string;
  packVersion: string;
  status: 'in_progress' | 'completed';
  currentQuarter: number;
  totalQuarters: number;
  currencySymbol: string;
  startingCash: number;
  buyFeeBps: number;
  sellFeeBps: number;
  payCashInterest: boolean;
  cash: number;
  holdings: Record<string, number>;
  avgCostBasis: Record<string, number>;
  prices: Record<string, number>;
  priceHistory: Record<string, number[]>;
  lastChangePct: Record<string, number | null>;
  dividends: Record<string, number>;
  peRatios: Record<string, number | undefined>;
  marketMood: 'bull' | 'neutral' | 'bear';
  macro?: MacroSnapshot;
  currentEventCard: EventCard | null;
  queuedOrders: QueuedOrder[];
  indexBenchmark: IndexBenchmarkState;
  totalDividendsCollected: number;
  totalCashInterestCollected: number;
  totalFeesPaid: number;
  peakPortfolioValue: number;
  maxDrawdownPct: number;
  peakIndexValue: number;
  indexMaxDrawdownPct: number;
  recapHistory: QuarterRecap[];
  startedAt: string;
  updatedAt: string;
}

export interface PortfolioSummary {
  cash: number;
  reservedCash: number;
  availableCash: number;
  holdingsValue: number;
  projectedHoldingsValue: number;
  pendingFees: number;
  totalValue: number;
  indexBenchmarkValue: number;
  portfolioTotalReturnPct: number;
  indexTotalReturnPct: number;
  beatIndexPct: number;
  maxDrawdownPct: number;
  indexMaxDrawdownPct: number;
}

export interface SectorAllocation {
  label: string;
  isCash: boolean;
  value: number;
  weightPct: number;
}

export interface CompanyBoardView {
  id: string;
  name: string;
  sector: string;
  price: number;
  priceHistory: number[];
  lastChangePct: number | null;
  quarterlyDividend: number;
  annualDividendYieldPct: number;
  peRatio?: number;
  reportText: string;
  sharesOwned: number;
  positionValue: number;
  portfolioWeightPct: number;
  avgCostBasis: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
  queuedOrder?: QueuedOrder;
}

export type EngineResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundPct(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function computeOrderFee(grossAmount: number, feeBps: number): number {
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) return 0;
  if (!Number.isFinite(feeBps) || feeBps <= 0) return 0;
  return roundMoney(grossAmount * (feeBps / 10_000));
}

export function createInitialRunState(
  pack: ChapterPack,
  runId: string,
  nowIso: string = new Date().toISOString(),
): GameRunState {
  const holdings: Record<string, number> = {};
  const avgCostBasis: Record<string, number> = {};
  const prices: Record<string, number> = {};
  const priceHistory: Record<string, number[]> = {};
  const lastChangePct: Record<string, number | null> = {};
  const dividends: Record<string, number> = {};
  const peRatios: Record<string, number | undefined> = {};
  const indexHoldings: Record<string, number> = {};

  const startingCash = roundMoney(pack.rules.startingCash);
  const allocationPerCompany = startingCash / pack.companies.length;

  for (const company of pack.companies) {
    const initialPrice = roundMoney(company.initialPrice);
    holdings[company.id] = 0;
    avgCostBasis[company.id] = 0;
    prices[company.id] = initialPrice;
    priceHistory[company.id] = [initialPrice];
    lastChangePct[company.id] = null;
    dividends[company.id] = roundMoney(company.quarterlyDividend);
    peRatios[company.id] = company.initialPE;
    indexHoldings[company.id] = allocationPerCompany / company.initialPrice;
  }

  return {
    runId,
    packId: pack.packId,
    packVersion: pack.packVersion,
    status: 'in_progress',
    currentQuarter: 0,
    totalQuarters: pack.rules.totalQuarters,
    currencySymbol: pack.rules.currencySymbol,
    startingCash,
    buyFeeBps: pack.rules.buyFeeBps ?? 0,
    sellFeeBps: pack.rules.sellFeeBps ?? 0,
    payCashInterest: pack.rules.payCashInterest ?? false,
    cash: startingCash,
    holdings,
    avgCostBasis,
    prices,
    priceHistory,
    lastChangePct,
    dividends,
    peRatios,
    marketMood: 'neutral',
    macro: undefined,
    currentEventCard: null,
    queuedOrders: [],
    indexBenchmark: {
      holdings: indexHoldings,
      cash: 0,
    },
    totalDividendsCollected: 0,
    totalCashInterestCollected: 0,
    totalFeesPaid: 0,
    peakPortfolioValue: startingCash,
    maxDrawdownPct: 0,
    peakIndexValue: startingCash,
    indexMaxDrawdownPct: 0,
    recapHistory: [],
    startedAt: nowIso,
    updatedAt: nowIso,
  };
}

export function isOpeningPhase(state: GameRunState): boolean {
  return state.currentQuarter === 0;
}

export function getCurrentQuarterCard(
  state: GameRunState,
  pack: ChapterPack,
): QuarterDeckCard | null {
  if (state.currentQuarter < 1) return null;
  return pack.deck[state.currentQuarter - 1] ?? null;
}

export function getCurrentEventCard(
  state: GameRunState,
  pack: ChapterPack,
): EventCard | null {
  if (state.currentQuarter < 1) return null;
  return (
    state.currentEventCard ??
    pack.deck[state.currentQuarter - 1]?.eventCard ??
    null
  );
}

function hasOwnKey(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function calculateOrderBreakdown(
  state: GameRunState,
  companyId: string,
  side: TradeSide,
  quantity: number,
): OrderBreakdown {
  const price = hasOwnKey(state.prices, companyId)
    ? state.prices[companyId]!
    : 0;
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const grossAmount = roundMoney(safeQty * price);
  const feeBps =
    side === 'buy'
      ? Math.max(0, state.buyFeeBps ?? 0)
      : Math.max(0, state.sellFeeBps ?? 0);
  const fee = computeOrderFee(grossAmount, feeBps);
  const netTotal =
    side === 'buy'
      ? roundMoney(grossAmount + fee)
      : roundMoney(Math.max(0, grossAmount - fee));
  const netCashImpact = side === 'buy' ? -netTotal : netTotal;

  return {
    grossAmount,
    fee,
    feeBps,
    netCashImpact,
    netTotal,
  };
}

export function getReservedCash(
  state: GameRunState,
  excludeCompanyId?: string,
): number {
  let reserved = 0;
  for (const order of state.queuedOrders) {
    if (order.side !== 'buy') continue;
    if (excludeCompanyId && order.companyId === excludeCompanyId) continue;
    const { netTotal } = calculateOrderBreakdown(
      state,
      order.companyId,
      'buy',
      order.quantity,
    );
    reserved = roundMoney(reserved + netTotal);
  }
  return roundMoney(reserved);
}

export function getQueuedSellProceeds(
  state: GameRunState,
  excludeCompanyId?: string,
): number {
  let proceeds = 0;
  for (const order of state.queuedOrders) {
    if (order.side !== 'sell') continue;
    if (excludeCompanyId && order.companyId === excludeCompanyId) continue;
    const { netTotal } = calculateOrderBreakdown(
      state,
      order.companyId,
      'sell',
      order.quantity,
    );
    proceeds = roundMoney(proceeds + netTotal);
  }
  return roundMoney(proceeds);
}

export function computeNetProjectedCash(
  state: GameRunState,
  orders: readonly QueuedOrder[],
): number {
  let sellProceeds = 0;
  let buyCost = 0;
  for (const order of orders) {
    const { netTotal } = calculateOrderBreakdown(
      state,
      order.companyId,
      order.side,
      order.quantity,
    );
    if (order.side === 'sell') {
      sellProceeds = roundMoney(sellProceeds + netTotal);
    } else {
      buyCost = roundMoney(buyCost + netTotal);
    }
  }
  return roundMoney(state.cash + sellProceeds - buyCost);
}

export function getProjectedCash(
  state: GameRunState,
  excludeCompanyId?: string,
): number {
  const orders = excludeCompanyId
    ? state.queuedOrders.filter((o) => o.companyId !== excludeCompanyId)
    : state.queuedOrders;
  return computeNetProjectedCash(state, orders);
}

export function getAvailableCash(
  state: GameRunState,
  excludeCompanyId?: string,
): number {
  return roundMoney(Math.max(0, getProjectedCash(state, excludeCompanyId)));
}

export function getQueuedSellShares(
  state: GameRunState,
  companyId: string,
): number {
  let qty = 0;
  for (const order of state.queuedOrders) {
    if (order.companyId === companyId && order.side === 'sell') {
      qty += order.quantity;
    }
  }
  return qty;
}

export function getMaxBuyQuantity(
  state: GameRunState,
  companyId: string,
  replaceExistingForCompany = false,
): number {
  if (!hasOwnKey(state.prices, companyId)) return 0;
  const price = state.prices[companyId];
  if (price === undefined || !Number.isFinite(price) || price <= 0) return 0;
  const available = getAvailableCash(
    state,
    replaceExistingForCompany ? companyId : undefined,
  );
  if (!Number.isFinite(available) || available <= 0) return 0;

  const buyFeeBps = Math.max(0, state.buyFeeBps ?? 0);
  if (buyFeeBps <= 0) {
    return Math.floor((available + 1e-9) / price);
  }

  const totalCostFor = (qty: number): number => {
    const gross = roundMoney(qty * price);
    return roundMoney(gross + computeOrderFee(gross, buyFeeBps));
  };

  let qty = Math.floor(
    (available + 1e-9) / (price * (1 + buyFeeBps / 10_000)),
  );
  while (qty > 0 && totalCostFor(qty) > available + 1e-9) {
    qty -= 1;
  }
  while (totalCostFor(qty + 1) <= available + 1e-9) {
    qty += 1;
  }
  return qty;
}

export function getMaxSellQuantity(
  state: GameRunState,
  companyId: string,
  replaceExistingForCompany = false,
): number {
  if (!hasOwnKey(state.holdings, companyId)) return 0;
  const owned = state.holdings[companyId] ?? 0;
  if (replaceExistingForCompany) return owned;
  return Math.max(0, owned - getQueuedSellShares(state, companyId));
}

export function computeHoldingsValue(state: GameRunState): number {
  let total = 0;
  for (const [companyId, shares] of Object.entries(state.holdings)) {
    const price = state.prices[companyId] ?? 0;
    total += shares * price;
  }
  return roundMoney(total);
}

export function computeIndexValue(state: GameRunState): number {
  let equityValue = 0;
  for (const [companyId, units] of Object.entries(
    state.indexBenchmark.holdings,
  )) {
    const price = state.prices[companyId] ?? 0;
    equityValue += units * price;
  }
  return roundMoney(state.indexBenchmark.cash + equityValue);
}

export function computeProjectedHoldings(
  state: GameRunState,
): Record<string, number> {
  const projected: Record<string, number> = { ...state.holdings };
  for (const order of state.queuedOrders) {
    const current = projected[order.companyId] ?? 0;
    if (order.side === 'buy') {
      projected[order.companyId] = current + order.quantity;
    } else {
      projected[order.companyId] = Math.max(0, current - order.quantity);
    }
  }
  return projected;
}

export function computeProjectedHoldingsValue(state: GameRunState): number {
  const projected = computeProjectedHoldings(state);
  let total = 0;
  for (const [companyId, shares] of Object.entries(projected)) {
    const price = state.prices[companyId] ?? 0;
    total += shares * price;
  }
  return roundMoney(total);
}

export function getPendingOrderFees(state: GameRunState): number {
  let totalFees = 0;
  for (const order of state.queuedOrders) {
    const { fee } = calculateOrderBreakdown(
      state,
      order.companyId,
      order.side,
      order.quantity,
    );
    totalFees = roundMoney(totalFees + fee);
  }
  return totalFees;
}

export function getPortfolioSummary(state: GameRunState): PortfolioSummary {
  const reservedCash = getReservedCash(state);
  const availableCash = getAvailableCash(state);
  const holdingsValue = computeHoldingsValue(state);
  const projectedHoldingsValue = computeProjectedHoldingsValue(state);
  const pendingFees = getPendingOrderFees(state);
  const totalValue = roundMoney(state.cash + holdingsValue);
  const indexBenchmarkValue = computeIndexValue(state);

  const portfolioTotalReturnPct =
    state.startingCash > 0
      ? roundPct(((totalValue - state.startingCash) / state.startingCash) * 100)
      : 0;
  const indexTotalReturnPct =
    state.startingCash > 0
      ? roundPct(
          ((indexBenchmarkValue - state.startingCash) / state.startingCash) *
            100,
        )
      : 0;
  const beatIndexPct = roundPct(portfolioTotalReturnPct - indexTotalReturnPct);

  return {
    cash: roundMoney(state.cash),
    reservedCash,
    availableCash,
    holdingsValue,
    projectedHoldingsValue,
    pendingFees,
    totalValue,
    indexBenchmarkValue,
    portfolioTotalReturnPct,
    indexTotalReturnPct,
    beatIndexPct,
    maxDrawdownPct: state.maxDrawdownPct ?? 0,
    indexMaxDrawdownPct: state.indexMaxDrawdownPct ?? 0,
  };
}

export function getSectorAllocations(
  state: GameRunState,
  pack: ChapterPack,
  includeQueued = true,
): SectorAllocation[] {
  const holdings = includeQueued
    ? computeProjectedHoldings(state)
    : state.holdings;
  const cashValue = includeQueued
    ? getAvailableCash(state)
    : roundMoney(state.cash);

  const valueBySector = new Map<string, number>();
  let totalEquity = 0;

  for (const company of pack.companies) {
    const shares = holdings[company.id] ?? 0;
    if (shares <= 0) continue;
    const price = state.prices[company.id] ?? company.initialPrice;
    const val = roundMoney(shares * price);
    if (val <= 0) continue;
    totalEquity = roundMoney(totalEquity + val);
    valueBySector.set(
      company.sector,
      roundMoney((valueBySector.get(company.sector) ?? 0) + val),
    );
  }

  const denominator = roundMoney(totalEquity + cashValue);
  if (denominator <= 0) return [];

  const sectors: SectorAllocation[] = Array.from(valueBySector.entries())
    .map(([sector, value]) => ({
      label: sector,
      isCash: false,
      value,
      weightPct: roundPct((value / denominator) * 100),
    }))
    .sort((a, b) => b.value - a.value);

  if (cashValue > 0.005) {
    sectors.push({
      label: 'Cash',
      isCash: true,
      value: cashValue,
      weightPct: roundPct((cashValue / denominator) * 100),
    });
  }

  return sectors;
}

export function getBoardCompanies(
  state: GameRunState,
  pack: ChapterPack,
): CompanyBoardView[] {
  const quarterCard: QuarterDeckCard | undefined =
    state.currentQuarter >= 1
      ? pack.deck[Math.min(state.currentQuarter - 1, pack.deck.length - 1)]
      : undefined;
  const reportByCompany = new Map(
    (quarterCard?.companyReports ?? []).map((r) => [r.companyId, r]),
  );
  const orderByCompany = new Map(
    state.queuedOrders.map((o) => [o.companyId, o]),
  );
  const totalPortfolioValue = roundMoney(state.cash + computeHoldingsValue(state));

  return pack.companies.map((company) => {
    const price = state.prices[company.id] ?? company.initialPrice;
    const quarterlyDividend =
      state.dividends[company.id] ?? company.quarterlyDividend;
    const sharesOwned = state.holdings[company.id] ?? 0;
    const positionValue = roundMoney(sharesOwned * price);
    const portfolioWeightPct =
      totalPortfolioValue > 0 && positionValue > 0
        ? roundPct((positionValue / totalPortfolioValue) * 100)
        : 0;
    const annualDividendYieldPct =
      price > 0 && quarterlyDividend > 0
        ? roundPct(((quarterlyDividend * 4) / price) * 100)
        : 0;

    const rawAvgCost = state.avgCostBasis?.[company.id] ?? 0;
    const hasCostBasis = sharesOwned > 0 && rawAvgCost > 0;
    const avgCostBasis = hasCostBasis ? roundMoney(rawAvgCost) : null;
    const unrealizedPnl = hasCostBasis
      ? roundMoney((price - rawAvgCost) * sharesOwned)
      : null;
    const unrealizedPnlPct = hasCostBasis
      ? roundPct(((price - rawAvgCost) / rawAvgCost) * 100)
      : null;

    const storedHistory = state.priceHistory?.[company.id];
    const priceHistory =
      Array.isArray(storedHistory) && storedHistory.length > 0
        ? storedHistory
        : [roundMoney(price)];

    return {
      id: company.id,
      name: company.name,
      sector: company.sector,
      price,
      priceHistory,
      lastChangePct: state.lastChangePct[company.id] ?? null,
      quarterlyDividend,
      annualDividendYieldPct,
      peRatio: state.peRatios[company.id],
      reportText:
        reportByCompany.get(company.id)?.previewReport ?? company.summary,
      sharesOwned,
      positionValue,
      portfolioWeightPct,
      avgCostBasis,
      unrealizedPnl,
      unrealizedPnlPct,
      queuedOrder: orderByCompany.get(company.id),
    };
  });
}

export function setQueuedOrder(
  state: GameRunState,
  order: QueuedOrder,
  nowIso: string = new Date().toISOString(),
): EngineResult<GameRunState> {
  if (state.status !== 'in_progress') {
    return { ok: false, error: 'Cannot queue trades on a completed chapter.' };
  }
  if (!Number.isInteger(order.quantity) || order.quantity < 0) {
    return { ok: false, error: 'Order quantity must be a non-negative integer.' };
  }
  if (!hasOwnKey(state.prices, order.companyId)) {
    return { ok: false, error: 'Unknown company.' };
  }
  const price = state.prices[order.companyId]!;
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: 'Invalid share price for this company.' };
  }

  if (order.quantity === 0) {
    return removeQueuedOrder(state, order.companyId, nowIso);
  }

  if (order.side === 'sell') {
    const owned = state.holdings[order.companyId] ?? 0;
    if (order.quantity > owned) {
      return {
        ok: false,
        error: 'Insufficient shares owned for this sell order.',
      };
    }
  }

  const remaining = state.queuedOrders.filter(
    (o) => o.companyId !== order.companyId,
  );
  const nextOrders = [...remaining, { ...order }];
  const netProjectedCash = computeNetProjectedCash(state, nextOrders);
  if (netProjectedCash < -1e-9) {
    return {
      ok: false,
      error:
        order.side === 'buy'
          ? 'Insufficient cash available for this buy order.'
          : 'Cannot reduce this sell order because queued buy orders depend on its proceeds. Reduce or cancel queued buys first.',
    };
  }

  return {
    ok: true,
    value: {
      ...state,
      queuedOrders: nextOrders,
      updatedAt: nowIso,
    },
  };
}

export function removeQueuedOrder(
  state: GameRunState,
  companyId: string,
  nowIso: string = new Date().toISOString(),
): EngineResult<GameRunState> {
  if (state.status !== 'in_progress') {
    return {
      ok: false,
      error: 'Cannot modify queued trades on a completed chapter.',
    };
  }

  const nextOrders = state.queuedOrders.filter(
    (o) => o.companyId !== companyId,
  );
  const netProjectedCash = computeNetProjectedCash(state, nextOrders);
  if (netProjectedCash < -1e-9) {
    return {
      ok: false,
      error:
        'Cannot cancel this sell order because queued buy orders depend on its proceeds. Reduce or cancel queued buys first.',
    };
  }

  return {
    ok: true,
    value: {
      ...state,
      queuedOrders: nextOrders,
      updatedAt: nowIso,
    },
  };
}

export function resolveQuarter(
  state: GameRunState,
  pack: ChapterPack,
  nowIso: string = new Date().toISOString(),
): EngineResult<{ state: GameRunState; recap: QuarterRecap }> {
  if (state.status !== 'in_progress') {
    return { ok: false, error: 'This chapter run is already completed.' };
  }

  const targetQuarter = state.currentQuarter + 1;
  if (targetQuarter > pack.rules.totalQuarters) {
    return {
      ok: false,
      error: `All ${pack.rules.totalQuarters} quarters have already been resolved.`,
    };
  }

  const quarterCard = pack.deck[targetQuarter - 1];
  if (!quarterCard) {
    return {
      ok: false,
      error: `Missing deck card for quarter ${targetQuarter}.`,
    };
  }

  const companyById = new Map(pack.companies.map((c) => [c.id, c]));

  const portfolioValueBefore = roundMoney(
    state.cash + computeHoldingsValue(state),
  );
  const indexValueBefore = computeIndexValue(state);

  // 1. Execute queued orders (sells first, then buys)
  let nextCash = state.cash;
  const nextHoldings: Record<string, number> = { ...state.holdings };
  const nextAvgCostBasis: Record<string, number> = {
    ...(state.avgCostBasis ?? {}),
  };
  const executedOrders: ExecutedOrder[] = [];
  let totalFeesPaid = 0;

  const buyFeeBps = Math.max(0, state.buyFeeBps ?? 0);
  const sellFeeBps = Math.max(0, state.sellFeeBps ?? 0);

  const sortedOrders = [...state.queuedOrders].sort((a, b) => {
    if (a.side === b.side) return 0;
    return a.side === 'sell' ? -1 : 1;
  });

  for (const order of sortedOrders) {
    const price = state.prices[order.companyId];
    const company = companyById.get(order.companyId);
    if (price === undefined || !company) continue;
    if (!Number.isInteger(order.quantity) || order.quantity <= 0) continue;

    if (order.side === 'sell') {
      const owned = nextHoldings[order.companyId] ?? 0;
      const execQty = Math.min(order.quantity, owned);
      if (execQty <= 0) continue;
      const grossProceeds = roundMoney(execQty * price);
      const fee = computeOrderFee(grossProceeds, sellFeeBps);
      const netProceeds = roundMoney(Math.max(0, grossProceeds - fee));
      const remainingShares = owned - execQty;
      nextHoldings[order.companyId] = remainingShares;
      if (remainingShares <= 0) {
        nextAvgCostBasis[order.companyId] = 0;
      }
      nextCash = roundMoney(nextCash + netProceeds);
      totalFeesPaid = roundMoney(totalFeesPaid + fee);
      executedOrders.push({
        companyId: order.companyId,
        companyName: company.name,
        side: 'sell',
        quantity: execQty,
        executionPrice: price,
        fee,
        totalAmount: netProceeds,
      });
    } else {
      const grossCost = roundMoney(order.quantity * price);
      const fee = computeOrderFee(grossCost, buyFeeBps);
      const netCost = roundMoney(grossCost + fee);
      if (netCost > nextCash + 1e-9) continue;
      const prevShares = nextHoldings[order.companyId] ?? 0;
      const prevAvg = nextAvgCostBasis[order.companyId] ?? 0;
      const newShares = prevShares + order.quantity;
      nextHoldings[order.companyId] = newShares;
      nextAvgCostBasis[order.companyId] =
        newShares > 0
          ? roundMoney((prevShares * prevAvg + netCost) / newShares)
          : 0;
      nextCash = roundMoney(nextCash - netCost);
      totalFeesPaid = roundMoney(totalFeesPaid + fee);
      executedOrders.push({
        companyId: order.companyId,
        companyName: company.name,
        side: 'buy',
        quantity: order.quantity,
        executionPrice: price,
        fee,
        totalAmount: netCost,
      });
    }
  }

  // 2. Pay quarterly cash interest (if enabled by pack rules) on uninvested post-trade cash
  const applicableRatePct =
    quarterCard.macro?.interestRatePct ?? state.macro?.interestRatePct ?? 0;
  let cashInterestCollected = 0;
  if (state.payCashInterest && applicableRatePct > 0 && nextCash > 0) {
    cashInterestCollected = roundMoney(
      nextCash * (applicableRatePct / 100 / 4),
    );
    nextCash = roundMoney(nextCash + cashInterestCollected);
  }

  // 3. Pay quarterly dividends on post-trade holdings & accumulate passive index dividends
  let dividendsCollected = 0;
  const dividendPaidByCompany: Record<string, number> = {};
  let indexDividendPool = state.indexBenchmark.cash;

  for (const company of pack.companies) {
    const rate = state.dividends[company.id] ?? 0;
    const shares = nextHoldings[company.id] ?? 0;
    const paid = roundMoney(shares * rate);
    dividendPaidByCompany[company.id] = paid;
    dividendsCollected = roundMoney(dividendsCollected + paid);

    const indexUnits = state.indexBenchmark.holdings[company.id] ?? 0;
    indexDividendPool += indexUnits * rate;
  }
  nextCash = roundMoney(nextCash + dividendsCollected);

  // 4. Apply share price movements & next quarter metrics (with dynamic P/E scaling)
  const nextPrices: Record<string, number> = { ...state.prices };
  const nextPriceHistory: Record<string, number[]> = {};
  for (const company of pack.companies) {
    const existing = state.priceHistory?.[company.id];
    nextPriceHistory[company.id] =
      Array.isArray(existing) && existing.length > 0
        ? [...existing]
        : [roundMoney(state.prices[company.id] ?? company.initialPrice)];
  }
  const nextLastChangePct: Record<string, number | null> = {
    ...state.lastChangePct,
  };
  const nextDividends: Record<string, number> = { ...state.dividends };
  const nextPeRatios: Record<string, number | undefined> = {
    ...state.peRatios,
  };
  const companyMovers: CompanyMoverRecap[] = [];
  const reportedCompanyIds = new Set<string>();

  for (const report of quarterCard.companyReports) {
    const company = companyById.get(report.companyId);
    if (!company) continue;
    reportedCompanyIds.add(company.id);

    const previousPrice = state.prices[report.companyId] ?? company.initialPrice;
    const rawNewPrice = roundMoney(
      previousPrice * (1 + report.priceChangePct / 100),
    );
    const wasClamped = rawNewPrice < MIN_SHARE_PRICE;
    const newPrice = wasClamped ? MIN_SHARE_PRICE : rawNewPrice;
    const effectiveChangePct =
      wasClamped && previousPrice > 0
        ? roundPct(((newPrice - previousPrice) / previousPrice) * 100)
        : report.priceChangePct;

    nextPrices[report.companyId] = newPrice;
    nextPriceHistory[report.companyId]!.push(newPrice);
    nextLastChangePct[report.companyId] = effectiveChangePct;
    if (report.nextDividend !== undefined) {
      nextDividends[report.companyId] = roundMoney(report.nextDividend);
    }
    if (report.nextPE !== undefined) {
      nextPeRatios[report.companyId] = report.nextPE;
    } else if (
      state.peRatios[report.companyId] !== undefined &&
      previousPrice > 0
    ) {
      const scaledPE = roundMoney(
        state.peRatios[report.companyId]! * (newPrice / previousPrice),
      );
      nextPeRatios[report.companyId] = Math.min(500, Math.max(1, scaledPE));
    }

    const sharesHeld = nextHoldings[company.id] ?? 0;
    const dividendPaid = dividendPaidByCompany[company.id] ?? 0;
    const pricePnl = roundMoney((newPrice - previousPrice) * sharesHeld);
    const totalPnl = roundMoney(pricePnl + dividendPaid);

    companyMovers.push({
      companyId: company.id,
      companyName: company.name,
      sector: company.sector,
      previousPrice,
      newPrice,
      priceChangePct: effectiveChangePct,
      dividendPaid,
      sharesHeld,
      pricePnl,
      totalPnl,
      whyItMoved: report.whyItMoved,
    });
  }

  // Any company absent from this quarter's reports resets its lastChangePct to 0
  for (const company of pack.companies) {
    if (!reportedCompanyIds.has(company.id)) {
      nextLastChangePct[company.id] = 0;
      nextPriceHistory[company.id]!.push(
        nextPrices[company.id] ?? company.initialPrice,
      );
    }
  }

  companyMovers.sort(
    (a, b) => Math.abs(b.priceChangePct) - Math.abs(a.priceChangePct),
  );

  // 5. Total Return (DRIP) Index: reinvest quarterly dividends equally at quarter-end prices
  const nextIndexHoldings: Record<string, number> = {
    ...state.indexBenchmark.holdings,
  };
  let nextIndexCash = 0;
  if (indexDividendPool > 0 && pack.companies.length > 0) {
    const reinvestPerCompany = indexDividendPool / pack.companies.length;
    for (const company of pack.companies) {
      const endPrice = nextPrices[company.id] ?? company.initialPrice;
      if (endPrice > 0) {
        nextIndexHoldings[company.id] =
          (nextIndexHoldings[company.id] ?? 0) + reinvestPerCompany / endPrice;
      } else {
        nextIndexCash = roundMoney(nextIndexCash + reinvestPerCompany);
      }
    }
  }

  // 6. Compute end-of-quarter values, returns, and peak-to-trough max drawdown
  let nextHoldingsValue = 0;
  let nextIndexEquityValue = 0;
  for (const company of pack.companies) {
    const price = nextPrices[company.id] ?? company.initialPrice;
    nextHoldingsValue += (nextHoldings[company.id] ?? 0) * price;
    nextIndexEquityValue += (nextIndexHoldings[company.id] ?? 0) * price;
  }

  const portfolioValueAfter = roundMoney(nextCash + nextHoldingsValue);
  const indexValueAfter = roundMoney(nextIndexCash + nextIndexEquityValue);

  const prevPeakPortfolio = state.peakPortfolioValue ?? state.startingCash;
  const nextPeakPortfolio = Math.max(prevPeakPortfolio, portfolioValueAfter);
  const currentPortfolioDd =
    nextPeakPortfolio > 0
      ? roundPct(
          ((portfolioValueAfter - nextPeakPortfolio) / nextPeakPortfolio) * 100,
        )
      : 0;
  const nextMaxDrawdownPct = Math.min(
    state.maxDrawdownPct ?? 0,
    currentPortfolioDd,
  );

  const prevPeakIndex = state.peakIndexValue ?? state.startingCash;
  const nextPeakIndex = Math.max(prevPeakIndex, indexValueAfter);
  const currentIndexDd =
    nextPeakIndex > 0
      ? roundPct(((indexValueAfter - nextPeakIndex) / nextPeakIndex) * 100)
      : 0;
  const nextIndexMaxDrawdownPct = Math.min(
    state.indexMaxDrawdownPct ?? 0,
    currentIndexDd,
  );

  const portfolioReturnPct =
    portfolioValueBefore > 0
      ? roundPct(
          ((portfolioValueAfter - portfolioValueBefore) /
            portfolioValueBefore) *
            100,
        )
      : 0;
  const indexReturnPct =
    indexValueBefore > 0
      ? roundPct(
          ((indexValueAfter - indexValueBefore) / indexValueBefore) * 100,
        )
      : 0;

  const dividendSnippet =
    dividendsCollected > 0
      ? `; Dividends paid ${state.currencySymbol}${Math.round(dividendsCollected).toLocaleString('en-GB')}`
      : '';
  const interestSnippet =
    cashInterestCollected > 0
      ? `; Cash interest ${state.currencySymbol}${Math.round(cashInterestCollected).toLocaleString('en-GB')}`
      : '';
  const recapBannerLine = quarterCard.eventCard.recapLine
    ? `${quarterCard.eventCard.recapLine}${dividendSnippet}${interestSnippet}`
    : `${quarterCard.eventCard.headline}${dividendSnippet}${interestSnippet}`;

  const recap: QuarterRecap = {
    quarter: targetQuarter,
    eventCard: quarterCard.eventCard,
    portfolioValueBefore,
    portfolioValueAfter,
    portfolioReturnPct,
    indexValueBefore,
    indexValueAfter,
    indexReturnPct,
    dividendsCollected,
    cashInterestCollected,
    totalFeesPaid,
    executedOrders,
    companyMovers,
    recapBannerLine,
  };

  const isFinalQuarter = targetQuarter >= pack.rules.totalQuarters;

  const nextState: GameRunState = {
    ...state,
    status: isFinalQuarter ? 'completed' : 'in_progress',
    currentQuarter: targetQuarter,
    cash: nextCash,
    holdings: nextHoldings,
    avgCostBasis: nextAvgCostBasis,
    prices: nextPrices,
    priceHistory: nextPriceHistory,
    lastChangePct: nextLastChangePct,
    dividends: nextDividends,
    peRatios: nextPeRatios,
    marketMood: quarterCard.marketMood,
    macro: quarterCard.macro ? { ...quarterCard.macro } : state.macro,
    currentEventCard: quarterCard.eventCard,
    queuedOrders: [],
    indexBenchmark: {
      holdings: nextIndexHoldings,
      cash: nextIndexCash,
    },
    totalDividendsCollected: roundMoney(
      state.totalDividendsCollected + dividendsCollected,
    ),
    totalCashInterestCollected: roundMoney(
      (state.totalCashInterestCollected ?? 0) + cashInterestCollected,
    ),
    totalFeesPaid: roundMoney((state.totalFeesPaid ?? 0) + totalFeesPaid),
    peakPortfolioValue: nextPeakPortfolio,
    maxDrawdownPct: nextMaxDrawdownPct,
    peakIndexValue: nextPeakIndex,
    indexMaxDrawdownPct: nextIndexMaxDrawdownPct,
    recapHistory: [...state.recapHistory, recap],
    updatedAt: nowIso,
  };

  return { ok: true, value: { state: nextState, recap } };
}

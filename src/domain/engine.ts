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
  totalAmount: number;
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
  cash: number;
  holdings: Record<string, number>;
  prices: Record<string, number>;
  lastChangePct: Record<string, number | null>;
  dividends: Record<string, number>;
  peRatios: Record<string, number | undefined>;
  marketMood: 'bull' | 'neutral' | 'bear';
  macro?: MacroSnapshot;
  currentEventCard: EventCard | null;
  queuedOrders: QueuedOrder[];
  indexBenchmark: IndexBenchmarkState;
  totalDividendsCollected: number;
  recapHistory: QuarterRecap[];
  startedAt: string;
  updatedAt: string;
}

export interface PortfolioSummary {
  cash: number;
  reservedCash: number;
  availableCash: number;
  holdingsValue: number;
  totalValue: number;
  indexBenchmarkValue: number;
  portfolioTotalReturnPct: number;
  indexTotalReturnPct: number;
  beatIndexPct: number;
}

export interface CompanyBoardView {
  id: string;
  name: string;
  sector: string;
  price: number;
  lastChangePct: number | null;
  quarterlyDividend: number;
  peRatio?: number;
  reportText: string;
  sharesOwned: number;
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

export function createInitialRunState(
  pack: ChapterPack,
  runId: string,
  nowIso: string = new Date().toISOString(),
): GameRunState {
  const holdings: Record<string, number> = {};
  const prices: Record<string, number> = {};
  const lastChangePct: Record<string, number | null> = {};
  const dividends: Record<string, number> = {};
  const peRatios: Record<string, number | undefined> = {};
  const indexHoldings: Record<string, number> = {};

  const allocationPerCompany = pack.rules.startingCash / pack.companies.length;

  for (const company of pack.companies) {
    holdings[company.id] = 0;
    prices[company.id] = roundMoney(company.initialPrice);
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
    startingCash: roundMoney(pack.rules.startingCash),
    cash: roundMoney(pack.rules.startingCash),
    holdings,
    prices,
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

export function getReservedCash(
  state: GameRunState,
  excludeCompanyId?: string,
): number {
  let reserved = 0;
  for (const order of state.queuedOrders) {
    if (order.side !== 'buy') continue;
    if (excludeCompanyId && order.companyId === excludeCompanyId) continue;
    const price = hasOwnKey(state.prices, order.companyId)
      ? state.prices[order.companyId]!
      : 0;
    reserved = roundMoney(reserved + roundMoney(order.quantity * price));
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
    const price = hasOwnKey(state.prices, order.companyId)
      ? state.prices[order.companyId]!
      : 0;
    proceeds = roundMoney(proceeds + roundMoney(order.quantity * price));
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
    const price = hasOwnKey(state.prices, order.companyId)
      ? state.prices[order.companyId]!
      : 0;
    const lineAmount = roundMoney(order.quantity * price);
    if (order.side === 'sell') {
      sellProceeds = roundMoney(sellProceeds + lineAmount);
    } else {
      buyCost = roundMoney(buyCost + lineAmount);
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
  return Math.floor((available + 1e-9) / price);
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

export function getPortfolioSummary(state: GameRunState): PortfolioSummary {
  const reservedCash = getReservedCash(state);
  const availableCash = getAvailableCash(state);
  const holdingsValue = computeHoldingsValue(state);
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
    totalValue,
    indexBenchmarkValue,
    portfolioTotalReturnPct,
    indexTotalReturnPct,
    beatIndexPct,
  };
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

  return pack.companies.map((company) => ({
    id: company.id,
    name: company.name,
    sector: company.sector,
    price: state.prices[company.id] ?? company.initialPrice,
    lastChangePct: state.lastChangePct[company.id] ?? null,
    quarterlyDividend:
      state.dividends[company.id] ?? company.quarterlyDividend,
    peRatio: state.peRatios[company.id],
    reportText:
      reportByCompany.get(company.id)?.previewReport ?? company.summary,
    sharesOwned: state.holdings[company.id] ?? 0,
    queuedOrder: orderByCompany.get(company.id),
  }));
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
  const executedOrders: ExecutedOrder[] = [];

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
      const proceeds = roundMoney(execQty * price);
      nextHoldings[order.companyId] = owned - execQty;
      nextCash = roundMoney(nextCash + proceeds);
      executedOrders.push({
        companyId: order.companyId,
        companyName: company.name,
        side: 'sell',
        quantity: execQty,
        executionPrice: price,
        totalAmount: proceeds,
      });
    } else {
      const cost = roundMoney(order.quantity * price);
      if (cost > nextCash + 1e-9) continue;
      nextHoldings[order.companyId] =
        (nextHoldings[order.companyId] ?? 0) + order.quantity;
      nextCash = roundMoney(nextCash - cost);
      executedOrders.push({
        companyId: order.companyId,
        companyName: company.name,
        side: 'buy',
        quantity: order.quantity,
        executionPrice: price,
        totalAmount: cost,
      });
    }
  }

  // 2. Pay quarterly dividends on post-trade holdings & passive index holdings
  let dividendsCollected = 0;
  const dividendPaidByCompany: Record<string, number> = {};
  let nextIndexCash = state.indexBenchmark.cash;

  for (const company of pack.companies) {
    const rate = state.dividends[company.id] ?? 0;
    const shares = nextHoldings[company.id] ?? 0;
    const paid = roundMoney(shares * rate);
    dividendPaidByCompany[company.id] = paid;
    dividendsCollected = roundMoney(dividendsCollected + paid);

    const indexUnits = state.indexBenchmark.holdings[company.id] ?? 0;
    nextIndexCash = roundMoney(nextIndexCash + indexUnits * rate);
  }
  nextCash = roundMoney(nextCash + dividendsCollected);

  // 3. Apply share price movements & next quarter metrics
  const nextPrices: Record<string, number> = { ...state.prices };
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
    nextLastChangePct[report.companyId] = effectiveChangePct;
    if (report.nextDividend !== undefined) {
      nextDividends[report.companyId] = roundMoney(report.nextDividend);
    }
    if (report.nextPE !== undefined) {
      nextPeRatios[report.companyId] = report.nextPE;
    }

    companyMovers.push({
      companyId: company.id,
      companyName: company.name,
      sector: company.sector,
      previousPrice,
      newPrice,
      priceChangePct: effectiveChangePct,
      dividendPaid: dividendPaidByCompany[company.id] ?? 0,
      sharesHeld: nextHoldings[company.id] ?? 0,
      whyItMoved: report.whyItMoved,
    });
  }

  // Any company absent from this quarter's reports resets its lastChangePct to 0
  for (const company of pack.companies) {
    if (!reportedCompanyIds.has(company.id)) {
      nextLastChangePct[company.id] = 0;
    }
  }

  companyMovers.sort(
    (a, b) => Math.abs(b.priceChangePct) - Math.abs(a.priceChangePct),
  );

  // 4. Compute end-of-quarter values & returns
  let nextHoldingsValue = 0;
  let nextIndexEquityValue = 0;
  for (const company of pack.companies) {
    const price = nextPrices[company.id] ?? company.initialPrice;
    nextHoldingsValue += (nextHoldings[company.id] ?? 0) * price;
    nextIndexEquityValue +=
      (state.indexBenchmark.holdings[company.id] ?? 0) * price;
  }

  const portfolioValueAfter = roundMoney(nextCash + nextHoldingsValue);
  const indexValueAfter = roundMoney(nextIndexCash + nextIndexEquityValue);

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
  const recapBannerLine = quarterCard.eventCard.recapLine
    ? `${quarterCard.eventCard.recapLine}${dividendSnippet}`
    : `${quarterCard.eventCard.headline}${dividendSnippet}`;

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
    prices: nextPrices,
    lastChangePct: nextLastChangePct,
    dividends: nextDividends,
    peRatios: nextPeRatios,
    marketMood: quarterCard.marketMood,
    macro: quarterCard.macro ? { ...quarterCard.macro } : state.macro,
    currentEventCard: quarterCard.eventCard,
    queuedOrders: [],
    indexBenchmark: {
      holdings: { ...state.indexBenchmark.holdings },
      cash: nextIndexCash,
    },
    totalDividendsCollected: roundMoney(
      state.totalDividendsCollected + dividendsCollected,
    ),
    recapHistory: [...state.recapHistory, recap],
    updatedAt: nowIso,
  };

  return { ok: true, value: { state: nextState, recap } };
}

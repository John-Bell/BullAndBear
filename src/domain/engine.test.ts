import { describe, expect, it } from 'vitest';
import ch01Basics from '../packs/ch01-basics.json';
import { ChapterPackSchema, type ChapterPack } from './schema';
import {
  calculateOrderBreakdown,
  computeIndexValue,
  createInitialRunState,
  getAvailableCash,
  getBoardCompanies,
  getMaxBuyQuantity,
  getPortfolioSummary,
  getSectorAllocations,
  removeQueuedOrder,
  resolveQuarter,
  roundMoney,
  setQueuedOrder,
  type GameRunState,
} from './engine';

const ch01Pack: ChapterPack = ChapterPackSchema.parse(ch01Basics);

function makeMiniPack(): ChapterPack {
  return ChapterPackSchema.parse({
    schemaVersion: 1,
    packId: 'mini-test',
    packVersion: '1.0.0',
    title: 'Mini Engine Test',
    description: 'Four quarter deterministic pack for math checks.',
    conceptsUnlocked: ['Dividends'],
    uiUnlocks: {
      showMarketMood: true,
      showPE: true,
      showMacroDials: true,
    },
    rules: {
      totalQuarters: 4,
      startingCash: 1000,
      currencySymbol: '£',
    },
    companies: [
      {
        id: 'alpha-co',
        name: 'Alpha Co.',
        sector: 'Utilities',
        initialPrice: 100,
        quarterlyDividend: 5,
        initialPE: 12,
        summary: 'Steady dividend utility.',
      },
      {
        id: 'beta-co',
        name: 'Beta Co.',
        sector: 'Tech',
        initialPrice: 50,
        quarterlyDividend: 0,
        initialPE: 30,
        summary: 'Zero-dividend growth company.',
      },
    ],
    deck: [1, 2, 3, 4].map((q) => ({
      quarter: q,
      marketMood: q % 2 === 1 ? 'bull' : 'bear',
      macro: { inflationPct: 2.5, inflationTrend: 'flat', interestRatePct: 4 },
      eventCard: {
        id: `ev-${q}`,
        category: 'Market Gazette',
        headline: `Quarter ${q} Event`,
        summary: `Summary for quarter ${q}.`,
        whyItMoved: `Explanation for quarter ${q}.`,
      },
      companyReports: [
        {
          companyId: 'alpha-co',
          previewReport: `Alpha preview Q${q}.`,
          priceChangePct: 10,
          whyItMoved: `Alpha rose 10 percent in Q${q}.`,
        },
        {
          companyId: 'beta-co',
          previewReport: `Beta preview Q${q}.`,
          priceChangePct: -20,
          whyItMoved: `Beta fell 20 percent in Q${q}.`,
        },
      ],
    })),
  });
}

function makeRotationPack(): ChapterPack {
  return ChapterPackSchema.parse({
    schemaVersion: 1,
    packId: 'rotation-test',
    packVersion: '1.0.0',
    title: 'Rotation Test Pack',
    description: 'Two equal-priced companies for sell-then-buy rotation tests.',
    conceptsUnlocked: ['Risk & Spread'],
    uiUnlocks: {
      showMarketMood: false,
      showPE: false,
      showMacroDials: false,
    },
    rules: {
      totalQuarters: 4,
      startingCash: 600,
      currencySymbol: '£',
    },
    companies: [
      {
        id: 'company-a',
        name: 'Company A',
        sector: 'Transport',
        initialPrice: 50,
        quarterlyDividend: 1,
        summary: 'First company at £50 per share.',
      },
      {
        id: 'company-b',
        name: 'Company B',
        sector: 'Consumer',
        initialPrice: 50,
        quarterlyDividend: 2,
        summary: 'Second company at £50 per share.',
      },
    ],
    deck: [1, 2, 3, 4].map((q) => ({
      quarter: q,
      marketMood: 'neutral',
      eventCard: {
        id: `rot-ev-${q}`,
        category: 'Market Gazette',
        headline: `Rotation Quarter ${q}`,
        summary: `Quarter ${q} trading session.`,
        whyItMoved: `Routine trading in Q${q}.`,
      },
      companyReports: [
        {
          companyId: 'company-a',
          previewReport: `Company A report Q${q}.`,
          priceChangePct: 4,
          whyItMoved: `Company A rose 4 percent in Q${q}.`,
        },
        {
          companyId: 'company-b',
          previewReport: `Company B report Q${q}.`,
          priceChangePct: 6,
          whyItMoved: `Company B rose 6 percent in Q${q}.`,
        },
      ],
    })),
  });
}

function createRotationStartState(pack: ChapterPack): GameRunState {
  const base = createInitialRunState(pack, 'run-rotation', '2026-01-01T00:00:00Z');
  return {
    ...base,
    cash: 100,
    holdings: {
      'company-a': 10,
      'company-b': 0,
    },
    prices: {
      'company-a': 50,
      'company-b': 50,
    },
  };
}

describe('Pure deterministic market engine', () => {
  it('initializes run state and equal-weight passive index benchmark accurately', () => {
    const pack = makeMiniPack();
    const state = createInitialRunState(pack, 'run-1', '2026-01-01T00:00:00Z');

    expect(state.cash).toBe(1000);
    expect(state.holdings).toEqual({ 'alpha-co': 0, 'beta-co': 0 });
    expect(state.currentQuarter).toBe(0);
    expect(state.currentEventCard).toBeNull();
    expect(state.marketMood).toBe('neutral');
    expect(state.macro).toBeUndefined();
    expect(state.status).toBe('in_progress');
    expect(computeIndexValue(state)).toBe(1000);

    // £500 in Alpha (£100) = 5 units; £500 in Beta (£50) = 10 units
    expect(state.indexBenchmark.holdings['alpha-co']).toBe(5);
    expect(state.indexBenchmark.holdings['beta-co']).toBe(10);
  });

  it('guards against insufficient cash (including reserved cash from other buys)', () => {
    const pack = makeMiniPack();
    const initial = createInitialRunState(pack, 'run-cash');

    // Queue buy of 8 shares of Alpha (£800) -> succeeds, £200 left
    const step1 = setQueuedOrder(initial, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 8,
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(getAvailableCash(step1.value)).toBe(200);

    // Try to buy 5 shares of Beta (£250 > £200 available) -> rejected
    const tooExpensive = setQueuedOrder(step1.value, {
      companyId: 'beta-co',
      side: 'buy',
      quantity: 5,
    });
    expect(tooExpensive.ok).toBe(false);

    // Buying 4 shares of Beta (£200) -> succeeds, £0 available
    const exactFit = setQueuedOrder(step1.value, {
      companyId: 'beta-co',
      side: 'buy',
      quantity: 4,
    });
    expect(exactFit.ok).toBe(true);
    if (!exactFit.ok) return;
    expect(getAvailableCash(exactFit.value)).toBe(0);

    // Updating Alpha order via setQueuedOrder replaces existing reservation
    const adjusted = setQueuedOrder(exactFit.value, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 5,
    });
    expect(adjusted.ok).toBe(true);
    if (!adjusted.ok) return;
    expect(getAvailableCash(adjusted.value)).toBe(300);

    // Removing Beta order frees another £200
    const removed = removeQueuedOrder(adjusted.value, 'beta-co');
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(getAvailableCash(removed.value)).toBe(500);
  });

  it('guards against insufficient shares on sell orders', () => {
    const pack = makeMiniPack();
    const initial = createInitialRunState(pack, 'run-sell');

    // Selling when owning 0 shares fails
    const noShares = setQueuedOrder(initial, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 1,
    });
    expect(noShares.ok).toBe(false);

    // Buy 4 shares of Alpha and resolve Q1 so player owns 4 shares
    const queued = setQueuedOrder(initial, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 4,
    });
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;

    const q1 = resolveQuarter(queued.value, pack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(q1.value.state.holdings['alpha-co']).toBe(4);

    // Trying to sell 5 shares fails
    const overSell = setQueuedOrder(q1.value.state, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 5,
    });
    expect(overSell.ok).toBe(false);

    // Selling 3 shares succeeds, then trying to replace with 5 fails
    const partial = setQueuedOrder(q1.value.state, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 3,
    });
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;

    const secondOverSell = setQueuedOrder(partial.value, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 5,
    });
    expect(secondOverSell.ok).toBe(false);
  });

  it('calculates trade execution, dividend payouts, price updates, and index benchmark accurately', () => {
    const pack = makeMiniPack();
    const initial = createInitialRunState(pack, 'run-math');

    // Buy 10 shares of Alpha at £100 (£1000 total, £0 cash left)
    const queued = setQueuedOrder(initial, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 10,
    });
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;

    const resolved = resolveQuarter(queued.value, pack);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const { state, recap } = resolved.value;

    // Dividends: 10 shares * £5 = £50 cash
    expect(recap.dividendsCollected).toBe(50);
    expect(state.cash).toBe(50);

    // Price updates: Alpha £100 * 1.10 = £110; Beta £50 * 0.80 = £40
    expect(state.prices['alpha-co']).toBe(110);
    expect(state.prices['beta-co']).toBe(40);

    // Portfolio after Q1: £50 cash + (10 * £110) = £1,150 (+15.0%)
    expect(recap.portfolioValueAfter).toBe(1150);
    expect(recap.portfolioReturnPct).toBe(15);

    // Index benchmark after Q1:
    // 5 units Alpha * £110 = £550
    // 10 units Beta * £40 = £400
    // Index dividends: 5 * £5 + 10 * £0 = £25
    // Total index = £975 (-2.5%)
    expect(recap.indexValueAfter).toBe(975);
    expect(recap.indexReturnPct).toBe(-2.5);

    const summary = getPortfolioSummary(state);
    expect(summary.totalValue).toBe(1150);
    expect(summary.indexBenchmarkValue).toBe(975);
    expect(summary.beatIndexPct).toBe(17.5);
    expect(state.currentQuarter).toBe(1);
    expect(recap.quarter).toBe(1);
    expect(state.queuedOrders).toEqual([]);
  });

  it('plays through all quarters of Chapter 1 deterministically', () => {
    let state = createInitialRunState(ch01Pack, 'run-ch01');
    const totalQuarters = ch01Pack.rules.totalQuarters;

    // Diversify at Opening across available companies using affordable equal-slice quantities
    const budgetPerCompany = state.startingCash / ch01Pack.companies.length;
    for (const company of ch01Pack.companies) {
      const qty = Math.max(1, Math.floor((budgetPerCompany * 0.8) / company.initialPrice));
      const res = setQueuedOrder(state, {
        companyId: company.id,
        side: 'buy',
        quantity: qty,
      });
      expect(res.ok).toBe(true);
      if (res.ok) state = res.value;
    }

    // Track expected final dividend rates directly from the pack deck
    const expectedDividends: Record<string, number> = {};
    for (const company of ch01Pack.companies) {
      expectedDividends[company.id] = roundMoney(company.quarterlyDividend);
    }

    for (let q = 1; q <= totalQuarters; q += 1) {
      expect(state.currentQuarter).toBe(q - 1);
      const outcome = resolveQuarter(state, ch01Pack);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      state = outcome.value.state;
      expect(state.currentQuarter).toBe(q);

      for (const report of ch01Pack.deck[q - 1]!.companyReports) {
        if (report.nextDividend !== undefined) {
          expectedDividends[report.companyId] = roundMoney(report.nextDividend);
        }
      }
    }

    expect(state.status).toBe('completed');
    expect(state.recapHistory).toHaveLength(totalQuarters);
    expect(state.totalDividendsCollected).toBeGreaterThanOrEqual(0);
    expect(state.dividends).toEqual(expectedDividends);

    // Cannot resolve once completed
    const afterDone = resolveQuarter(state, ch01Pack);
    expect(afterDone.ok).toBe(false);

    // Sanity check net worth & index rounding
    const summary = getPortfolioSummary(state);
    expect(summary.totalValue).toBe(
      roundMoney(state.cash + summary.holdingsValue),
    );
    expect(summary.indexBenchmarkValue).toBeGreaterThan(0);
    expect(Number.isFinite(summary.indexBenchmarkValue)).toBe(true);
  });
});

describe('same-quarter sell-then-buy behaviour', () => {
  it('sell-then-buy succeeds: queued sell proceeds increase available cash and allow buying another stock', () => {
    const pack = makeRotationPack();
    const start = createRotationStartState(pack);

    expect(getAvailableCash(start)).toBe(100);
    expect(getMaxBuyQuantity(start, 'company-b', true)).toBe(2);

    // Queue sell of 10 shares of Company A (£500 proceeds) -> £600 available
    const afterSell = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(afterSell.ok).toBe(true);
    if (!afterSell.ok) return;

    expect(getAvailableCash(afterSell.value)).toBe(600);
    expect(getPortfolioSummary(afterSell.value).availableCash).toBe(600);
    // TradeSheet Max buy calculation for Company B uses getMaxBuyQuantity -> 12 shares (£600 / £50)
    expect(getMaxBuyQuantity(afterSell.value, 'company-b', true)).toBe(12);

    // Queue buy of 10 shares of Company B (£500 cost) -> £100 remaining available
    const afterBuy = setQueuedOrder(afterSell.value, {
      companyId: 'company-b',
      side: 'buy',
      quantity: 10,
    });
    expect(afterBuy.ok).toBe(true);
    if (!afterBuy.ok) return;

    expect(getAvailableCash(afterBuy.value)).toBe(100);
    expect(getPortfolioSummary(afterBuy.value).availableCash).toBe(100);
    // Re-opening Buy on Company B (replacing B's existing buy) still sees £600 available / max 12 shares
    expect(getAvailableCash(afterBuy.value, 'company-b')).toBe(600);
    expect(getMaxBuyQuantity(afterBuy.value, 'company-b', true)).toBe(12);
  });

  it('over-spending proceeds rejected: buying beyond £600 fails with an insufficient-cash error', () => {
    const pack = makeRotationPack();
    const start = createRotationStartState(pack);

    const afterSell = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(afterSell.ok).toBe(true);
    if (!afterSell.ok) return;
    expect(getAvailableCash(afterSell.value)).toBe(600);

    // 13 shares of Company B costs £650 > £600 available
    const viaSet = setQueuedOrder(afterSell.value, {
      companyId: 'company-b',
      side: 'buy',
      quantity: 13,
    });
    expect(viaSet.ok).toBe(false);
    if (!viaSet.ok) {
      expect(viaSet.error).toMatch(/insufficient cash/i);
    }
  });

  it('cancel/reduce guard: removing or reducing a queued sell is rejected if queued buys depend on its proceeds', () => {
    const pack = makeRotationPack();
    const start = createRotationStartState(pack);

    const afterSell = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(afterSell.ok).toBe(true);
    if (!afterSell.ok) return;

    const afterBuy = setQueuedOrder(afterSell.value, {
      companyId: 'company-b',
      side: 'buy',
      quantity: 10,
    });
    expect(afterBuy.ok).toBe(true);
    if (!afterBuy.ok) return;

    // Attempting to remove the sell order would leave £100 - £500 = -£400 -> rejected
    const cancelAttempt = removeQueuedOrder(afterBuy.value, 'company-a');
    expect(cancelAttempt.ok).toBe(false);
    if (!cancelAttempt.ok) {
      expect(cancelAttempt.error).toMatch(/depend on its proceeds/i);
    }

    // Attempting to set sell quantity to 0 also fails with the same guard
    const zeroAttempt = setQueuedOrder(afterBuy.value, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 0,
    });
    expect(zeroAttempt.ok).toBe(false);

    // Attempting to reduce the sell from 10 to 2 shares (£100 + £100 - £500 = -£300) -> rejected
    const reduceAttempt = setQueuedOrder(afterBuy.value, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 2,
    });
    expect(reduceAttempt.ok).toBe(false);
    if (!reduceAttempt.ok) {
      expect(reduceAttempt.error).toMatch(/depend on its proceeds/i);
    }

    // Reducing the sell to 8 shares (£100 + £400 - £500 = £0) IS allowed
    const validReduce = setQueuedOrder(afterBuy.value, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 8,
    });
    expect(validReduce.ok).toBe(true);
    if (validReduce.ok) {
      expect(getAvailableCash(validReduce.value)).toBe(0);
    }
  });

  it('resolution order: resolveQuarter executes sells before buys, settles holdings, clears queue, and keeps cash >= £100 plus dividends', () => {
    const pack = makeRotationPack();
    const start = createRotationStartState(pack);

    const afterSell = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(afterSell.ok).toBe(true);
    if (!afterSell.ok) return;

    const afterBuy = setQueuedOrder(afterSell.value, {
      companyId: 'company-b',
      side: 'buy',
      quantity: 10,
    });
    expect(afterBuy.ok).toBe(true);
    if (!afterBuy.ok) return;

    const resolved = resolveQuarter(afterBuy.value, pack);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const { state, recap } = resolved.value;

    // Sell executed before buy in executedOrders
    expect(recap.executedOrders).toHaveLength(2);
    expect(recap.executedOrders[0]!.side).toBe('sell');
    expect(recap.executedOrders[0]!.companyId).toBe('company-a');
    expect(recap.executedOrders[1]!.side).toBe('buy');
    expect(recap.executedOrders[1]!.companyId).toBe('company-b');

    // Holdings settled cleanly & queue cleared
    expect(state.holdings['company-a']).toBe(0);
    expect(state.holdings['company-b']).toBe(10);
    expect(state.queuedOrders).toEqual([]);

    // Post-trade cash = £100 + £500 (sell A) - £500 (buy B) = £100
    // Post-trade dividends on 10 shares of Company B (£2/sh) = £20
    expect(recap.dividendsCollected).toBe(20);
    expect(state.cash).toBe(120);
    expect(state.cash).toBeGreaterThanOrEqual(100);
  });
});

describe('engine edge cases & invariants', () => {
  it('enforces the share price floor under stacked severe drops and guards divide-by-zero in getMaxBuyQuantity', () => {
    const crashPack = ChapterPackSchema.parse({
      schemaVersion: 1,
      packId: 'crash-floor-test',
      packVersion: '1.0.0',
      title: 'Severe Crash Pack',
      description: 'Stacked -60 percent drops to test minimum price floor.',
      conceptsUnlocked: ['Risk & Spread'],
      uiUnlocks: {
        showMarketMood: true,
        showPE: false,
        showMacroDials: false,
      },
      rules: {
        totalQuarters: 8,
        startingCash: 1000,
        currencySymbol: '£',
      },
      companies: [
        {
          id: 'penny-co',
          name: 'Penny Co.',
          sector: 'Tech',
          initialPrice: 1,
          quarterlyDividend: 0,
          summary: 'Low-priced volatile company.',
        },
        {
          id: 'steady-co',
          name: 'Steady Co.',
          sector: 'Utilities',
          initialPrice: 20,
          quarterlyDividend: 0.5,
          summary: 'Steady comparison company.',
        },
      ],
      deck: [1, 2, 3, 4, 5, 6, 7, 8].map((q) => ({
        quarter: q,
        marketMood: 'bear',
        eventCard: {
          id: `crash-${q}`,
          category: 'Crash',
          headline: `Severe Selloff Q${q}`,
          summary: `Heavy market drop in quarter ${q}.`,
          whyItMoved: `Loss of confidence in quarter ${q}.`,
        },
        companyReports: [
          {
            companyId: 'penny-co',
            previewReport: `Troubled quarter ${q}.`,
            priceChangePct: -60,
            whyItMoved: `Sharp selloff in Q${q}.`,
          },
          {
            companyId: 'steady-co',
            previewReport: `Calm quarter ${q}.`,
            priceChangePct: 0,
            whyItMoved: `Unchanged in Q${q}.`,
          },
        ],
      })),
    });

    let state = createInitialRunState(crashPack, 'run-floor', '2026-01-01T00:00:00Z');
    for (let q = 1; q <= 8; q += 1) {
      const resolved = resolveQuarter(state, crashPack, '2026-01-01T00:00:00Z');
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      state = resolved.value.state;
      expect(state.prices['penny-co']).toBeGreaterThanOrEqual(0.5);
    }
    expect(state.prices['penny-co']).toBe(0.5);

    // Synthetic £0.00 / negative / NaN share prices must never yield Infinity or NaN
    const zeroPriceState: GameRunState = {
      ...state,
      status: 'in_progress',
      prices: { ...state.prices, 'penny-co': 0 },
    };
    const maxAtZero = getMaxBuyQuantity(zeroPriceState, 'penny-co', true);
    expect(maxAtZero).toBe(0);
    expect(Number.isFinite(maxAtZero)).toBe(true);

    const negPriceState: GameRunState = {
      ...zeroPriceState,
      prices: { ...state.prices, 'penny-co': -10 },
    };
    expect(getMaxBuyQuantity(negPriceState, 'penny-co', true)).toBe(0);

    const nanPriceState: GameRunState = {
      ...zeroPriceState,
      prices: { ...state.prices, 'penny-co': Number.NaN },
    };
    expect(getMaxBuyQuantity(nanPriceState, 'penny-co', true)).toBe(0);
  });

  it('maintains floating-point pence precision across fractional prices, dividends, and Max buys', () => {
    const pencePack = ChapterPackSchema.parse({
      schemaVersion: 1,
      packId: 'pence-precision-test',
      packVersion: '1.0.0',
      title: 'Pence Precision Pack',
      description: 'Fractional pence prices and dividends.',
      conceptsUnlocked: ['Dividends'],
      uiUnlocks: {
        showMarketMood: false,
        showPE: false,
        showMacroDials: false,
      },
      rules: {
        totalQuarters: 4,
        startingCash: 543,
        currencySymbol: '£',
      },
      companies: [
        {
          id: 'thames-co',
          name: 'Thames Foods',
          sector: 'Consumer',
          initialPrice: 18.1,
          quarterlyDividend: 0.65,
          summary: 'Consumer stock priced at £18.10 with £0.65 dividend.',
        },
        {
          id: 'penny-util',
          name: 'Pennine Grid',
          sector: 'Utilities',
          initialPrice: 1.3,
          quarterlyDividend: 0.15,
          summary: 'Utility stock priced at £1.30.',
        },
      ],
      deck: [1, 2, 3, 4].map((q) => ({
        quarter: q,
        marketMood: 'neutral',
        eventCard: {
          id: `pence-ev-${q}`,
          category: 'Market Gazette',
          headline: `Quiet Session Q${q}`,
          summary: `Steady quarter ${q}.`,
          whyItMoved: `Routine trading in Q${q}.`,
        },
        companyReports: [
          {
            companyId: 'thames-co',
            previewReport: `Steady grocery sales Q${q}.`,
            priceChangePct: 0,
            whyItMoved: `Flat in Q${q}.`,
          },
          {
            companyId: 'penny-util',
            previewReport: `Steady grid output Q${q}.`,
            priceChangePct: 0,
            whyItMoved: `Flat in Q${q}.`,
          },
        ],
      })),
    });

    // £543.00 / £18.10 === 30 shares exactly (classic IEEE-754 edge case: 18.1 * 3 = 54.300000000000004)
    let state = createInitialRunState(pencePack, 'run-pence', '2026-01-01T00:00:00Z');
    const maxThames = getMaxBuyQuantity(state, 'thames-co', true);
    expect(maxThames).toBe(30);

    const maxBuy = setQueuedOrder(state, {
      companyId: 'thames-co',
      side: 'buy',
      quantity: maxThames,
    });
    expect(maxBuy.ok).toBe(true);
    if (!maxBuy.ok) return;
    expect(getAvailableCash(maxBuy.value)).toBe(0);

    // Resolve Q1: buys 30 shares -> cash £0 -> receives 30 * £0.65 = £19.50 dividend
    const q1 = resolveQuarter(maxBuy.value, pencePack, '2026-01-01T00:00:00Z');
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    state = q1.value.state;
    expect(q1.value.recap.dividendsCollected).toBe(19.5);
    expect(state.cash).toBe(19.5);

    // £19.50 / £1.30 === 15 shares exactly
    const maxUtil = getMaxBuyQuantity(state, 'penny-util', true);
    expect(maxUtil).toBe(15);

    const buyUtilMax = setQueuedOrder(state, {
      companyId: 'penny-util',
      side: 'buy',
      quantity: maxUtil,
    });
    expect(buyUtilMax.ok).toBe(true);
    if (!buyUtilMax.ok) return;
    expect(getAvailableCash(buyUtilMax.value)).toBe(0);

    // Sell 3 shares of Thames (£54.30) and check exact penny rounding
    const sellThames = setQueuedOrder(buyUtilMax.value, {
      companyId: 'thames-co',
      side: 'sell',
      quantity: 3,
    });
    expect(sellThames.ok).toBe(true);
    if (!sellThames.ok) return;
    expect(getAvailableCash(sellThames.value)).toBe(54.3);

    const q2 = resolveQuarter(sellThames.value, pencePack, '2026-01-01T00:00:00Z');
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;
    // Cash: £19.50 + £54.30 (sell 3 Thames) - £19.50 (buy 15 Pennine) + (27 * £0.65 + 15 * £0.15)
    // Dividends = £17.55 + £2.25 = £19.80; Cash = £54.30 + £19.80 = £74.10
    expect(q2.value.recap.dividendsCollected).toBe(19.8);
    expect(q2.value.state.cash).toBe(74.1);
  });

  it('rejects invalid order inputs (negative, non-integer, NaN, Infinity, unknown or prototype companyId)', () => {
    const pack = makeRotationPack();
    const state = createRotationStartState(pack);

    expect(
      setQueuedOrder(state, { companyId: 'company-a', side: 'buy', quantity: -1 }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, { companyId: 'company-a', side: 'buy', quantity: 1.5 }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, { companyId: 'company-a', side: 'buy', quantity: Number.NaN }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, {
        companyId: 'company-a',
        side: 'buy',
        quantity: Number.POSITIVE_INFINITY,
      }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, {
        companyId: 'company-a',
        side: 'sell',
        quantity: Number.NEGATIVE_INFINITY,
      }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, { companyId: 'does-not-exist', side: 'buy', quantity: 1 }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, { companyId: 'toString', side: 'buy', quantity: 1 }).ok,
    ).toBe(false);
    expect(
      setQueuedOrder(state, { companyId: 'constructor', side: 'sell', quantity: 1 }).ok,
    ).toBe(false);
  });

  it('flipping order side on the same company replaces the existing order cleanly', () => {
    const pack = makeRotationPack();
    const start: GameRunState = {
      ...createRotationStartState(pack),
      cash: 500,
    };

    // Queue Buy 4 shares of Company A (£200 cost) -> £300 available
    const afterBuy = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'buy',
      quantity: 4,
    });
    expect(afterBuy.ok).toBe(true);
    if (!afterBuy.ok) return;
    expect(afterBuy.value.queuedOrders).toHaveLength(1);
    expect(getAvailableCash(afterBuy.value)).toBe(300);

    // Flip to Sell 4 shares of Company A (£200 proceeds) -> replaces Buy cleanly, £700 available
    const afterFlip = setQueuedOrder(afterBuy.value, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 4,
    });
    expect(afterFlip.ok).toBe(true);
    if (!afterFlip.ok) return;
    expect(afterFlip.value.queuedOrders).toEqual([
      { companyId: 'company-a', side: 'sell', quantity: 4 },
    ]);
    expect(getAvailableCash(afterFlip.value)).toBe(700);
  });

  it('locks dividend timing rule: post-trade holdings earn current-quarter dividends (buys earn, sells do not)', () => {
    const pack = makeRotationPack();
    // Start with £100 cash, 10 shares of A (£1/qtr dividend), 0 shares of B (£2/qtr dividend)
    const start = createRotationStartState(pack);

    // Sell 6 shares of A (leaving 4 shares -> £4 dividend) and buy 5 shares of B (holding 5 -> £10 dividend)
    const s1 = setQueuedOrder(start, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 6,
    });
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;

    const s2 = setQueuedOrder(s1.value, {
      companyId: 'company-b',
      side: 'buy',
      quantity: 5,
    });
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;

    const resolved = resolveQuarter(s2.value, pack, '2026-01-01T00:00:00Z');
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const moverA = resolved.value.recap.companyMovers.find(
      (m) => m.companyId === 'company-a',
    );
    const moverB = resolved.value.recap.companyMovers.find(
      (m) => m.companyId === 'company-b',
    );

    // Company A sold 6 -> 4 shares held post-trade -> 4 * £1 = £4
    expect(moverA?.sharesHeld).toBe(4);
    expect(moverA?.dividendPaid).toBe(4);

    // Company B bought 5 -> 5 shares held post-trade -> 5 * £2 = £10
    expect(moverB?.sharesHeld).toBe(5);
    expect(moverB?.dividendPaid).toBe(10);

    expect(resolved.value.recap.dividendsCollected).toBe(14);
  });

  it('enforces final-quarter boundary: rejects setQueuedOrder, removeQueuedOrder, and resolveQuarter after completion', () => {
    const firstCompanyId = ch01Pack.companies[0]!.id;
    let state = createInitialRunState(ch01Pack, 'run-boundary', '2026-01-01T00:00:00Z');
    for (let q = 1; q <= ch01Pack.rules.totalQuarters; q += 1) {
      const res = resolveQuarter(state, ch01Pack, '2026-01-01T00:00:00Z');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
    }

    expect(state.status).toBe('completed');
    expect(state.currentQuarter).toBe(ch01Pack.rules.totalQuarters);

    expect(
      setQueuedOrder(state, { companyId: firstCompanyId, side: 'buy', quantity: 1 }).ok,
    ).toBe(false);
    expect(removeQueuedOrder(state, firstCompanyId).ok).toBe(false);
    expect(resolveQuarter(state, ch01Pack).ok).toBe(false);
  });

  it('is strictly deterministic: identical order sequences yield identical final state, prices, net worth, and index benchmark', () => {
    const companyA = ch01Pack.companies[0]!.id;
    const companyB = ch01Pack.companies[1]!.id;

    const runScenario = () => {
      let state = createInitialRunState(ch01Pack, 'run-det', '2026-01-01T00:00:00Z');

      for (let q = 1; q <= ch01Pack.rules.totalQuarters; q += 1) {
        if (q === 1) {
          const qtyA = Math.max(1, Math.floor(getMaxBuyQuantity(state, companyA) / 3));
          const buyA = setQueuedOrder(
            state,
            { companyId: companyA, side: 'buy', quantity: qtyA },
            '2026-01-01T00:00:00Z',
          );
          expect(buyA.ok).toBe(true);
          if (buyA.ok) state = buyA.value;

          const qtyB = Math.max(1, Math.floor(getMaxBuyQuantity(state, companyB) / 3));
          const buyB = setQueuedOrder(
            state,
            { companyId: companyB, side: 'buy', quantity: qtyB },
            '2026-01-01T00:00:00Z',
          );
          expect(buyB.ok).toBe(true);
          if (buyB.ok) state = buyB.value;
        } else if (q === 3) {
          const sellQty = Math.max(1, Math.floor((state.holdings[companyA] ?? 0) / 2));
          if (sellQty > 0) {
            const sellA = setQueuedOrder(
              state,
              { companyId: companyA, side: 'sell', quantity: sellQty },
              '2026-01-01T00:00:00Z',
            );
            expect(sellA.ok).toBe(true);
            if (sellA.ok) state = sellA.value;
          }
        }

        const resolved = resolveQuarter(state, ch01Pack, '2026-01-01T00:00:00Z');
        expect(resolved.ok).toBe(true);
        if (resolved.ok) state = resolved.value.state;
      }

      return {
        state,
        summary: getPortfolioSummary(state),
      };
    };

    const runA = runScenario();
    const runB = runScenario();

    expect(runA.summary).toEqual(runB.summary);
    expect(runA.state.prices).toEqual(runB.state.prices);
    expect(runA.state.holdings).toEqual(runB.state.holdings);
    expect(runA.state.cash).toBe(runB.state.cash);
    expect(runA.state.indexBenchmark).toEqual(runB.state.indexBenchmark);
  });

  it('records actual clamped percentage change when share price hits MIN_SHARE_PRICE', () => {
    const pack = makeMiniPack();
    const clampedPack: ChapterPack = {
      ...pack,
      deck: pack.deck.map((card, idx) =>
        idx === 0
          ? {
              ...card,
              companyReports: [
                {
                  companyId: 'alpha-co',
                  previewReport: 'Severe shock.',
                  priceChangePct: -50,
                  whyItMoved: 'Clamped at floor.',
                },
                {
                  companyId: 'beta-co',
                  previewReport: 'Steady.',
                  priceChangePct: 0,
                  whyItMoved: 'Unchanged.',
                },
              ],
            }
          : card,
      ),
    };

    const start: GameRunState = {
      ...createInitialRunState(clampedPack, 'run-clamp', '2026-01-01T00:00:00Z'),
      prices: { 'alpha-co': 0.6, 'beta-co': 50 },
    };

    // £0.60 with -50% would be £0.30, clamped to £0.50 -> actual change = -16.7%
    const q1 = resolveQuarter(start, clampedPack, '2026-01-01T00:00:00Z');
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;

    expect(q1.value.state.prices['alpha-co']).toBe(0.5);
    expect(q1.value.state.lastChangePct['alpha-co']).toBe(-16.7);
    const alphaMover = q1.value.recap.companyMovers.find(
      (m) => m.companyId === 'alpha-co',
    );
    expect(alphaMover?.priceChangePct).toBe(-16.7);
  });

  it('resets lastChangePct to 0 for any company omitted from quarterCard.companyReports', () => {
    const pack = makeMiniPack();
    // Simulate a quarter card where beta-co is absent from companyReports
    const partialPack: ChapterPack = {
      ...pack,
      deck: pack.deck.map((card, idx) =>
        idx === 1
          ? {
              ...card,
              companyReports: card.companyReports.filter(
                (r) => r.companyId === 'alpha-co',
              ),
            }
          : card,
      ),
    };

    const start = createInitialRunState(partialPack, 'run-missing-report');
    const q1 = resolveQuarter(start, partialPack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    // After Q1, beta-co had -20%
    expect(q1.value.state.lastChangePct['beta-co']).toBe(-20);

    // After Q2 (where beta-co had no report), lastChangePct resets to 0 instead of staying -20
    const q2 = resolveQuarter(q1.value.state, partialPack);
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;
    expect(q2.value.state.lastChangePct['beta-co']).toBe(0);
    expect(q2.value.state.prices['beta-co']).toBe(q1.value.state.prices['beta-co']);
  });
});

describe('market realism & balance mechanics', () => {
  it('applies opt-in buyFeeBps and sellFeeBps accurately across order sizing, queuing, and execution', () => {
    const base = makeMiniPack();
    const feePack = ChapterPackSchema.parse({
      ...base,
      packId: 'fee-test',
      rules: {
        ...base.rules,
        startingCash: 1000,
        buyFeeBps: 50, // 0.50% buy fee (UK stamp duty)
        sellFeeBps: 25, // 0.25% sell fee
      },
    });

    const start = createInitialRunState(feePack, 'run-fees');
    // At £100/sh with 0.5% buy fee, 10 shares costs £1,005 > £1,000 -> max buy is 9 shares (£900 + £4.50 = £904.50)
    expect(getMaxBuyQuantity(start, 'alpha-co', true)).toBe(9);
    const overBuy = setQueuedOrder(start, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 10,
    });
    expect(overBuy.ok).toBe(false);

    const breakdownBuy = calculateOrderBreakdown(start, 'alpha-co', 'buy', 9);
    expect(breakdownBuy.grossAmount).toBe(900);
    expect(breakdownBuy.fee).toBe(4.5);
    expect(breakdownBuy.netTotal).toBe(904.5);

    const buy9 = setQueuedOrder(start, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 9,
    });
    expect(buy9.ok).toBe(true);
    if (!buy9.ok) return;
    expect(getAvailableCash(buy9.value)).toBe(95.5);

    const q1 = resolveQuarter(buy9.value, feePack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;

    // Cash: £1,000 - £904.50 (9 shares + £4.50 fee) + £45.00 dividend (9 * £5) = £140.50
    expect(q1.value.recap.totalFeesPaid).toBe(4.5);
    expect(q1.value.state.totalFeesPaid).toBe(4.5);
    expect(q1.value.recap.executedOrders[0]?.fee).toBe(4.5);
    expect(q1.value.state.cash).toBe(140.5);

    // Sell 5 shares at Q1 post-news price £110 -> gross £550, sell fee 0.25% = £1.38, net £548.62
    const sell5 = setQueuedOrder(q1.value.state, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 5,
    });
    expect(sell5.ok).toBe(true);
    if (!sell5.ok) return;
    expect(getAvailableCash(sell5.value)).toBe(roundMoney(140.5 + 548.62));

    const q2 = resolveQuarter(sell5.value, feePack);
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;
    expect(q2.value.recap.totalFeesPaid).toBe(1.38);
    expect(q2.value.state.totalFeesPaid).toBe(5.88);
    // Cash: £140.50 + £548.62 (net sell) + £20.00 (4 remaining shares * £5) = £709.12
    expect(q2.value.state.cash).toBe(709.12);
  });

  it('pays quarterly cash interest only when payCashInterest is enabled in pack rules', () => {
    const base = makeMiniPack(); // macro interestRatePct = 4% -> 1% per quarter
    const noInterestStart = createInitialRunState(base, 'run-no-int');
    const q1Off = resolveQuarter(noInterestStart, base);
    expect(q1Off.ok).toBe(true);
    if (!q1Off.ok) return;
    expect(q1Off.value.recap.cashInterestCollected).toBe(0);
    expect(q1Off.value.state.cash).toBe(1000);

    const interestPack = ChapterPackSchema.parse({
      ...base,
      packId: 'interest-test',
      rules: {
        ...base.rules,
        payCashInterest: true,
      },
    });
    const interestStart = createInitialRunState(interestPack, 'run-int');
    const q1On = resolveQuarter(interestStart, interestPack);
    expect(q1On.ok).toBe(true);
    if (!q1On.ok) return;
    // £1,000 * (4% / 4) = £10.00 interest
    expect(q1On.value.recap.cashInterestCollected).toBe(10);
    expect(q1On.value.state.totalCashInterestCollected).toBe(10);
    expect(q1On.value.state.cash).toBe(1010);
  });

  it('auto-scales P/E ratios proportionally with share price when nextPE is omitted and honors explicit nextPE', () => {
    const pack = makeMiniPack();
    // Alpha: initialPrice £100, initialPE 12, Q1 +10% -> £110 -> scaled P/E 13.2
    // Beta: initialPrice £50, initialPE 30, Q1 -20% -> £40 -> scaled P/E 24
    const start = createInitialRunState(pack, 'run-pe');
    const q1 = resolveQuarter(start, pack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(q1.value.state.peRatios['alpha-co']).toBe(13.2);
    expect(q1.value.state.peRatios['beta-co']).toBe(24);

    // Explicit nextPE overrides auto-scaling
    const overridePack: ChapterPack = {
      ...pack,
      deck: pack.deck.map((card, idx) =>
        idx === 0
          ? {
              ...card,
              companyReports: card.companyReports.map((r) =>
                r.companyId === 'alpha-co' ? { ...r, nextPE: 18 } : r,
              ),
            }
          : card,
      ),
    };
    const q1Override = resolveQuarter(start, overridePack);
    expect(q1Override.ok).toBe(true);
    if (!q1Override.ok) return;
    expect(q1Override.value.state.peRatios['alpha-co']).toBe(18);
  });

  it('tracks peak-to-trough maxDrawdownPct for both player portfolio and index', () => {
    const pack = makeMiniPack();
    const start = createInitialRunState(pack, 'run-dd');

    // Buy 20 shares of Beta (£50 each -> £1,000) which drops -20% every quarter
    const buyBeta = setQueuedOrder(start, {
      companyId: 'beta-co',
      side: 'buy',
      quantity: 20,
    });
    expect(buyBeta.ok).toBe(true);
    if (!buyBeta.ok) return;

    const q1 = resolveQuarter(buyBeta.value, pack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    // Portfolio drops from £1,000 -> £800 (-20.0%), Index drops £1,000 -> £975 (-2.5%)
    expect(q1.value.state.maxDrawdownPct).toBe(-20);
    expect(q1.value.state.indexMaxDrawdownPct).toBe(-2.5);

    const q2 = resolveQuarter(q1.value.state, pack);
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;
    // Beta drops another 20%: £800 -> £640 (-36.0% from £1,000 peak)
    expect(q2.value.state.maxDrawdownPct).toBe(-36);
    expect(getPortfolioSummary(q2.value.state).maxDrawdownPct).toBe(-36);
  });

  it('Chapter 1 balance invariants: realistic yields (<= 7%), Severn Grid has real drawdown, and no single-stock utility free lunch beats the Total Return index', () => {
    for (const company of ch01Pack.companies) {
      const annualYieldPct =
        ((company.quarterlyDividend * 4) / company.initialPrice) * 100;
      expect(annualYieldPct).toBeLessThanOrEqual(7);
    }

    // Simulate all-in Severn Grid with quarterly DRIP vs Total Return Index
    let state = createInitialRunState(ch01Pack, 'run-severn-check');
    for (let q = 1; q <= ch01Pack.rules.totalQuarters; q += 1) {
      const maxQty = getMaxBuyQuantity(state, 'severn-utilities', true);
      if (maxQty > 0) {
        const buy = setQueuedOrder(state, {
          companyId: 'severn-utilities',
          side: 'buy',
          quantity: maxQty,
        });
        expect(buy.ok).toBe(true);
        if (buy.ok) state = buy.value;
      }
      const res = resolveQuarter(state, ch01Pack);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
    }

    const summary = getPortfolioSummary(state);
    expect(summary.maxDrawdownPct).toBeLessThan(0);
    expect(summary.totalValue).toBeLessThan(summary.indexBenchmarkValue);
  });

  it('tracks weighted-average cost basis, unrealized P&L, price history, dividend yield, projected holdings, and sector allocations', () => {
    const pack = makeMiniPack();
    // Alpha: £100, £5/qtr div (20% annual yield), +10% every quarter
    // Beta: £50, £0 div, -20% every quarter
    let state = createInitialRunState(pack, 'run-analytics');

    // Opening Bell: priceHistory has initial prices only
    expect(state.priceHistory['alpha-co']).toEqual([100]);
    expect(state.priceHistory['beta-co']).toEqual([50]);

    // Queue buy of 4 shares of Alpha (£400) -> summary reconciles Cash After Queue (£600) + Projected Holdings (£400) = £1,000
    const buyQ0 = setQueuedOrder(state, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 4,
    });
    expect(buyQ0.ok).toBe(true);
    if (!buyQ0.ok) return;
    const summaryQueued = getPortfolioSummary(buyQ0.value);
    expect(summaryQueued.availableCash).toBe(600);
    expect(summaryQueued.projectedHoldingsValue).toBe(400);
    expect(
      roundMoney(
        summaryQueued.availableCash + summaryQueued.projectedHoldingsValue,
      ),
    ).toBe(summaryQueued.totalValue);

    const projectedSectors = getSectorAllocations(buyQ0.value, pack, true);
    expect(projectedSectors).toEqual([
      { label: 'Utilities', isCash: false, value: 400, weightPct: 40 },
      { label: 'Cash', isCash: true, value: 600, weightPct: 60 },
    ]);

    // Resolve Q1: Alpha moves £100 -> £110, pays £20 dividend on 4 shares
    const q1 = resolveQuarter(buyQ0.value, pack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    state = q1.value.state;

    expect(state.priceHistory['alpha-co']).toEqual([100, 110]);
    expect(state.avgCostBasis['alpha-co']).toBe(100);

    // Mover P&L attribution: 4 shares * (£110 - £100) = +£40 pricePnl; +£20 dividend = +£60 totalPnl
    const alphaMover = q1.value.recap.companyMovers.find(
      (m) => m.companyId === 'alpha-co',
    );
    expect(alphaMover?.pricePnl).toBe(40);
    expect(alphaMover?.totalPnl).toBe(60);

    // Board view analytics
    const boardQ1 = getBoardCompanies(state, pack);
    const alphaView = boardQ1.find((c) => c.id === 'alpha-co')!;
    expect(alphaView.avgCostBasis).toBe(100);
    expect(alphaView.positionValue).toBe(440);
    expect(alphaView.unrealizedPnl).toBe(40);
    expect(alphaView.unrealizedPnlPct).toBe(10);
    expect(alphaView.annualDividendYieldPct).toBe(18.2); // (£5 * 4) / £110 = 18.18% -> 18.2%

    // Buy 4 more shares of Alpha at £110 -> weighted avg cost = (4*100 + 4*110) / 8 = £105
    const buyMore = setQueuedOrder(state, {
      companyId: 'alpha-co',
      side: 'buy',
      quantity: 4,
    });
    expect(buyMore.ok).toBe(true);
    if (!buyMore.ok) return;
    const q2 = resolveQuarter(buyMore.value, pack);
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;
    expect(q2.value.state.holdings['alpha-co']).toBe(8);
    expect(q2.value.state.avgCostBasis['alpha-co']).toBe(105);
    expect(q2.value.state.priceHistory['alpha-co']).toEqual([100, 110, 121]);

    // Partial sell of 3 shares keeps avgCostBasis at £105; selling all resets to 0
    const sellPartial = setQueuedOrder(q2.value.state, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 3,
    });
    expect(sellPartial.ok).toBe(true);
    if (!sellPartial.ok) return;
    const q3 = resolveQuarter(sellPartial.value, pack);
    expect(q3.ok).toBe(true);
    if (!q3.ok) return;
    expect(q3.value.state.holdings['alpha-co']).toBe(5);
    expect(q3.value.state.avgCostBasis['alpha-co']).toBe(105);

    const sellAll = setQueuedOrder(q3.value.state, {
      companyId: 'alpha-co',
      side: 'sell',
      quantity: 5,
    });
    expect(sellAll.ok).toBe(true);
    if (!sellAll.ok) return;
    const q4 = resolveQuarter(sellAll.value, pack);
    expect(q4.ok).toBe(true);
    if (!q4.ok) return;
    expect(q4.value.state.holdings['alpha-co']).toBe(0);
    expect(q4.value.state.avgCostBasis['alpha-co']).toBe(0);
  });
});

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import ch01Basics from '../packs/ch01-basics.json';
import { db } from '../storage/db';
import { useAppStore } from '../store/useAppStore';
import { ChapterPackSchema, type ChapterPack } from './schema';
import {
  computeIndexValue,
  createInitialRunState,
  getBoardCompanies,
  getCurrentEventCard,
  getCurrentQuarterCard,
  getQueuedSellProceeds,
  isOpeningPhase,
  resolveQuarter,
  roundMoney,
  setQueuedOrder,
} from './engine';

const ch01Pack: ChapterPack = ChapterPackSchema.parse(ch01Basics);

function makeCrashTimingPack(totalQuarters: 2 | 4 = 4): ChapterPack {
  const baseDeck = [
    {
      quarter: 1,
      marketMood: 'bull' as const,
      macro: { inflationPct: 2.0, inflationTrend: 'flat' as const, interestRatePct: 3.5 },
      eventCard: {
        id: 'q1-calm',
        category: 'Market Gazette',
        headline: 'Q1 Calm Start Across Exchanges',
        summary: 'Trading opens calmly with flat share prices.',
        whyItMoved: 'No major surprises in Quarter 1.',
      },
      companyReports: [
        {
          companyId: 'company-a',
          previewReport: 'Q1 report: steady trading with no surprises.',
          priceChangePct: 0,
          nextDividend: 3,
          nextPE: 15,
          whyItMoved: 'Company A held steady at opening price in Q1.',
        },
        {
          companyId: 'company-b',
          previewReport: 'Q1 report: utility operations normal.',
          priceChangePct: 0,
          whyItMoved: 'Company B remained flat in Q1.',
        },
      ],
    },
    {
      quarter: 2,
      marketMood: 'bear' as const,
      macro: { inflationPct: 5.5, inflationTrend: 'up' as const, interestRatePct: 5.25 },
      eventCard: {
        id: 'q2-crash',
        category: 'Breaking Dispatch',
        headline: 'Company A Discloses Major Bad-Loan Loss',
        summary: 'Shock losses trigger an immediate selloff in Company A shares.',
        whyItMoved: 'Markets reprice bad news immediately when disclosed.',
      },
      companyReports: [
        {
          companyId: 'company-a',
          previewReport: 'Q2 shock: £180m bad-loan write-down rattles investors.',
          priceChangePct: -20,
          nextDividend: 1,
          nextPE: 9,
          whyItMoved: 'Company A plunged 20 percent on the bad-loan disclosure.',
        },
        {
          companyId: 'company-b',
          previewReport: 'Q2 report: defensive demand holds steady.',
          priceChangePct: 0,
          whyItMoved: 'Company B was unaffected.',
        },
      ],
    },
    {
      quarter: 3,
      marketMood: 'neutral' as const,
      macro: { inflationPct: 4.0, inflationTrend: 'down' as const, interestRatePct: 5.0 },
      eventCard: {
        id: 'q3-settle',
        category: 'Market Gazette',
        headline: 'Markets Stabilise After Q2 Shock',
        summary: 'Prices consolidate as investors digest earlier losses.',
        whyItMoved: 'Volatility cooled in Quarter 3.',
      },
      companyReports: [
        {
          companyId: 'company-a',
          previewReport: 'Q3 report: restructuring plan underway.',
          priceChangePct: 0,
          whyItMoved: 'Company A stabilised in Q3.',
        },
        {
          companyId: 'company-b',
          previewReport: 'Q3 report: steady cash flows.',
          priceChangePct: 0,
          whyItMoved: 'Company B stayed unchanged.',
        },
      ],
    },
    {
      quarter: 4,
      marketMood: 'neutral' as const,
      macro: { inflationPct: 3.0, inflationTrend: 'down' as const, interestRatePct: 4.5 },
      eventCard: {
        id: 'q4-close',
        category: 'Market Gazette',
        headline: 'Year Closes on Measured Note',
        summary: 'Final quarter dividends and closing valuations settle.',
        whyItMoved: 'Routine end-of-year closing session.',
      },
      companyReports: [
        {
          companyId: 'company-a',
          previewReport: 'Q4 report: balance sheet recovering gradually.',
          priceChangePct: 5,
          whyItMoved: 'Modest rebound for Company A in Q4.',
        },
        {
          companyId: 'company-b',
          previewReport: 'Q4 report: regular payout confirmed.',
          priceChangePct: 2,
          whyItMoved: 'Company B edged higher in Q4.',
        },
      ],
    },
  ];

  const pack: ChapterPack = {
    schemaVersion: 1,
    packId: `timing-test-${totalQuarters}q`,
    packVersion: '1.0.0',
    title: 'Quarter Timing Test Pack',
    description: 'Deterministic pack for testing post-news pricing and dividend timing.',
    conceptsUnlocked: ['Market Efficiency'],
    uiUnlocks: {
      showMarketMood: true,
      showPE: true,
      showMacroDials: true,
    },
    rules: {
      totalQuarters,
      startingCash: 1000,
      currencySymbol: '£',
      buyFeeBps: 0,
      sellFeeBps: 0,
      payCashInterest: false,
    },
    companies: [
      {
        id: 'company-a',
        name: 'Company A',
        sector: 'Finance',
        initialPrice: 100,
        quarterlyDividend: 5,
        initialPE: 14,
        summary: 'Opening summary: regional lender trading at £100.',
      },
      {
        id: 'company-b',
        name: 'Company B',
        sector: 'Utilities',
        initialPrice: 50,
        quarterlyDividend: 2,
        initialPE: 12,
        summary: 'Opening summary: defensive regional utility.',
      },
    ],
    deck: baseDeck.slice(0, totalQuarters),
  };

  return totalQuarters >= 4 ? ChapterPackSchema.parse(pack) : pack;
}

function make16QuarterPack(): ChapterPack {
  const changesA = [5, -10, 8, 4, -6, 12, 3, -4, 7, -8, 6, 2, -5, 9, 4, -3];
  const changesB = [-2, 6, 4, -5, 8, -3, 5, 6, -4, 7, -2, 5, 3, -6, 2, 4];

  return ChapterPackSchema.parse({
    schemaVersion: 1,
    packId: 'sixteen-quarter-benchmark',
    packVersion: '1.0.0',
    title: 'Sixteen Quarter Benchmark Pack',
    description: 'Full 16-quarter chapter verifying passive index benchmark math.',
    conceptsUnlocked: ['Compounding'],
    uiUnlocks: {
      showMarketMood: true,
      showPE: true,
      showMacroDials: true,
    },
    rules: {
      totalQuarters: 16,
      startingCash: 10000,
      currencySymbol: '£',
    },
    companies: [
      {
        id: 'alpha-bank',
        name: 'Alpha Bank',
        sector: 'Finance',
        initialPrice: 100,
        quarterlyDividend: 2,
        initialPE: 11,
        summary: 'Established commercial bank.',
      },
      {
        id: 'beta-grid',
        name: 'Beta Grid',
        sector: 'Utilities',
        initialPrice: 50,
        quarterlyDividend: 1.5,
        initialPE: 14,
        summary: 'Regulated national power utility.',
      },
    ],
    deck: Array.from({ length: 16 }, (_, idx) => {
      const q = idx + 1;
      return {
        quarter: q,
        marketMood: q % 3 === 0 ? 'bear' : q % 2 === 0 ? 'neutral' : 'bull',
        macro: { inflationPct: 2.5, inflationTrend: 'flat', interestRatePct: 4.0 },
        eventCard: {
          id: `q${q}-ev`,
          category: 'Market Gazette',
          headline: `Quarter ${q} Market Update`,
          summary: `Market summary for quarter ${q}.`,
          whyItMoved: `Drivers for quarter ${q}.`,
        },
        companyReports: [
          {
            companyId: 'alpha-bank',
            previewReport: `Alpha Bank Q${q} trading update.`,
            priceChangePct: changesA[idx]!,
            nextDividend: q === 8 ? 2.5 : undefined,
            whyItMoved: `Alpha moved ${changesA[idx]}% in Q${q}.`,
          },
          {
            companyId: 'beta-grid',
            previewReport: `Beta Grid Q${q} trading update.`,
            priceChangePct: changesB[idx]!,
            nextDividend: q === 12 ? 1.75 : undefined,
            whyItMoved: `Beta moved ${changesB[idx]}% in Q${q}.`,
          },
        ],
      };
    }),
  });
}

describe('Quarter timing ("Tomorrow\'s Newspaper" fix)', () => {
  it('Opening Bell (Quarter 0): shows initial prices/metrics/summaries with zero deck[0] news leaked', () => {
    const pack = makeCrashTimingPack(4);
    const opening = createInitialRunState(pack, 'run-opening', '2026-01-01T00:00:00Z');

    expect(opening.currentQuarter).toBe(0);
    expect(isOpeningPhase(opening)).toBe(true);
    expect(opening.status).toBe('in_progress');
    expect(opening.prices['company-a']).toBe(100);
    expect(opening.dividends['company-a']).toBe(5);
    expect(opening.peRatios['company-a']).toBe(14);
    expect(opening.lastChangePct['company-a']).toBeNull();

    // No deck[0] event card, market mood, macro, or previewReport visible at Opening
    expect(opening.currentEventCard).toBeNull();
    expect(getCurrentEventCard(opening, pack)).toBeNull();
    expect(getCurrentQuarterCard(opening, pack)).toBeNull();
    expect(opening.marketMood).toBe('neutral');
    expect(opening.macro).toBeUndefined();

    const board = getBoardCompanies(opening, pack);
    const compA = board.find((c) => c.id === 'company-a')!;
    expect(compA.price).toBe(100);
    expect(compA.reportText).toBe('Opening summary: regional lender trading at £100.');
    expect(compA.reportText).not.toContain('Q1 report');
  });

  it('prevents pre-news front-running: Q2 crash price (£80) is already applied when Q2 news becomes visible and selling yields £800', () => {
    const pack = makeCrashTimingPack(4);
    const opening = createInitialRunState(pack, 'run-no-frontrun', '2026-01-01T00:00:00Z');

    // Buy 10 shares of Company A at Opening (£100.00 each -> £1,000.00)
    const buyOpening = setQueuedOrder(opening, {
      companyId: 'company-a',
      side: 'buy',
      quantity: 10,
    });
    expect(buyOpening.ok).toBe(true);
    if (!buyOpening.ok) return;

    // Advance into Q1 (0% change)
    const q1 = resolveQuarter(buyOpening.value, pack, '2026-01-02T00:00:00Z');
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(q1.value.state.currentQuarter).toBe(1);
    expect(q1.value.state.prices['company-a']).toBe(100);
    expect(q1.value.state.currentEventCard?.id).toBe('q1-calm');

    // Advance into Q2 (-20% crash -> £80.00)
    const q2 = resolveQuarter(q1.value.state, pack, '2026-01-03T00:00:00Z');
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;

    const q2State = q2.value.state;
    const q2BoardA = getBoardCompanies(q2State, pack).find(
      (c) => c.id === 'company-a',
    )!;

    // As soon as Q2's eventCard & previewReport are visible in state, price is ALREADY £80.00 (not £100.00)
    expect(q2State.currentQuarter).toBe(2);
    expect(q2State.currentEventCard?.id).toBe('q2-crash');
    expect(getCurrentEventCard(q2State, pack)?.headline).toBe(
      'Company A Discloses Major Bad-Loan Loss',
    );
    expect(q2BoardA.reportText).toBe(
      'Q2 shock: £180m bad-loan write-down rattles investors.',
    );
    expect(q2State.prices['company-a']).toBe(80);
    expect(q2BoardA.price).toBe(80);
    expect(q2State.lastChangePct['company-a']).toBe(-20);
    expect(q2State.marketMood).toBe('bear');
    expect(q2State.peRatios['company-a']).toBe(9);
    expect(q2State.dividends['company-a']).toBe(1);

    // Queue a Sell of 10 shares during Q2 -> proceeds MUST be £800.00 (10 * £80.00), NOT £1,000.00
    const sellQ2 = setQueuedOrder(q2State, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(sellQ2.ok).toBe(true);
    if (!sellQ2.ok) return;
    expect(getQueuedSellProceeds(sellQ2.value)).toBe(800);

    // Advancing into Q3 executes the queued Q2 sell at £80.00 for £800.00 proceeds
    const q3 = resolveQuarter(sellQ2.value, pack, '2026-01-04T00:00:00Z');
    expect(q3.ok).toBe(true);
    if (!q3.ok) return;
    expect(q3.value.recap.executedOrders).toHaveLength(1);
    expect(q3.value.recap.executedOrders[0]).toMatchObject({
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
      executionPrice: 80,
      totalAmount: 800,
    });
    expect(q3.value.state.holdings['company-a']).toBe(0);
  });

  it('dividend timing: Opening buys receive Q1 dividend, and Q1 sells do not receive Q2 dividend', () => {
    const pack = makeCrashTimingPack(4);
    const opening = createInitialRunState(pack, 'run-div-timing', '2026-01-01T00:00:00Z');

    // Buy 10 shares of Company A at Opening (£5/qtr initial dividend)
    const buyOpening = setQueuedOrder(opening, {
      companyId: 'company-a',
      side: 'buy',
      quantity: 10,
    });
    expect(buyOpening.ok).toBe(true);
    if (!buyOpening.ok) return;

    // Advance into Q1: Opening buy executes and earns Q1's £5/share dividend -> £50.00
    const q1 = resolveQuarter(buyOpening.value, pack, '2026-01-02T00:00:00Z');
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(q1.value.recap.dividendsCollected).toBe(50);
    expect(q1.value.state.cash).toBe(50);
    // Q1's nextDividend (£3) is now active for Q2
    expect(q1.value.state.dividends['company-a']).toBe(3);

    // Sell all 10 shares during Q1
    const sellAllQ1 = setQueuedOrder(q1.value.state, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 10,
    });
    expect(sellAllQ1.ok).toBe(true);
    if (!sellAllQ1.ok) return;

    // Advance into Q2: Q1 sell executes before Q2 dividend payout -> £0.00 Q2 dividend
    const q2AllSold = resolveQuarter(sellAllQ1.value, pack, '2026-01-03T00:00:00Z');
    expect(q2AllSold.ok).toBe(true);
    if (!q2AllSold.ok) return;
    expect(q2AllSold.value.recap.dividendsCollected).toBe(0);
    expect(q2AllSold.value.state.holdings['company-a']).toBe(0);
    // Cash = £50 (Q1 dividend) + £1,000 (sell 10 @ £100 Q1 post-news price) + £0 (Q2 dividend)
    expect(q2AllSold.value.state.cash).toBe(1050);

    // Partial sell during Q1: sell 4 shares (keeping 6 shares) -> Q2 dividend is 6 * £3 = £18.00
    const sellPartialQ1 = setQueuedOrder(q1.value.state, {
      companyId: 'company-a',
      side: 'sell',
      quantity: 4,
    });
    expect(sellPartialQ1.ok).toBe(true);
    if (!sellPartialQ1.ok) return;

    const q2Partial = resolveQuarter(sellPartialQ1.value, pack, '2026-01-03T00:00:00Z');
    expect(q2Partial.ok).toBe(true);
    if (!q2Partial.ok) return;
    expect(q2Partial.value.state.holdings['company-a']).toBe(6);
    expect(q2Partial.value.recap.dividendsCollected).toBe(18);
  });

  it('final quarter completion: advancing from totalQuarters - 1 into totalQuarters applies moves/dividends and marks run completed immediately', () => {
    // Minimal 2-quarter test pack (totalQuarters = 2)
    const twoQuarterPack = makeCrashTimingPack(2);
    const opening = createInitialRunState(
      twoQuarterPack,
      'run-final-2q',
      '2026-01-01T00:00:00Z',
    );

    const buyOpening = setQueuedOrder(opening, {
      companyId: 'company-a',
      side: 'buy',
      quantity: 10,
    });
    expect(buyOpening.ok).toBe(true);
    if (!buyOpening.ok) return;

    // Advance Opening (0) -> Q1 (totalQuarters - 1)
    const q1 = resolveQuarter(buyOpening.value, twoQuarterPack);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(q1.value.state.currentQuarter).toBe(1);
    expect(q1.value.state.status).toBe('in_progress');
    expect(q1.value.recap.dividendsCollected).toBe(50);

    // Advance Q1 -> Q2 (final quarter): applies Q2 dividend (£3 * 10 = £30) & -20% crash (£80),
    // shows Q2 eventCard, and marks run completed without an extra dummy trade turn
    const q2 = resolveQuarter(q1.value.state, twoQuarterPack);
    expect(q2.ok).toBe(true);
    if (!q2.ok) return;

    expect(q2.value.state.currentQuarter).toBe(2);
    expect(q2.value.state.status).toBe('completed');
    expect(q2.value.state.prices['company-a']).toBe(80);
    expect(q2.value.state.currentEventCard?.id).toBe('q2-crash');
    expect(q2.value.recap.quarter).toBe(2);
    expect(q2.value.recap.dividendsCollected).toBe(30);
    expect(q2.value.state.cash).toBe(80); // £50 Q1 div + £30 Q2 div
    expect(q2.value.state.recapHistory).toHaveLength(2);

    // No further trading or extra dummy turn is permitted
    expect(
      setQueuedOrder(q2.value.state, {
        companyId: 'company-a',
        side: 'sell',
        quantity: 10,
      }).ok,
    ).toBe(false);
    expect(resolveQuarter(q2.value.state, twoQuarterPack).ok).toBe(false);
  });

  it('Total Return (DRIP) passive index benchmark allocates at initialPrice and reinvests quarterly dividends at quarter-end prices across all 16 quarters', () => {
    const pack = make16QuarterPack();
    let state = createInitialRunState(pack, 'run-16q', '2026-01-01T00:00:00Z');

    // Independent Total Return (DRIP) benchmark calculation
    let unitsA = 5000 / 100; // 50 units
    let unitsB = 5000 / 50; // 100 units
    let expectedPriceA = 100;
    let expectedPriceB = 50;
    let expectedDivA = 2;
    let expectedDivB = 1.5;

    expect(computeIndexValue(state)).toBe(10000);

    for (let q = 1; q <= 16; q += 1) {
      const card = pack.deck[q - 1]!;
      const repA = card.companyReports.find((r) => r.companyId === 'alpha-bank')!;
      const repB = card.companyReports.find((r) => r.companyId === 'beta-grid')!;

      const divPool = unitsA * expectedDivA + unitsB * expectedDivB;
      expectedPriceA = roundMoney(expectedPriceA * (1 + repA.priceChangePct / 100));
      expectedPriceB = roundMoney(expectedPriceB * (1 + repB.priceChangePct / 100));
      if (repA.nextDividend !== undefined) expectedDivA = roundMoney(repA.nextDividend);
      if (repB.nextDividend !== undefined) expectedDivB = roundMoney(repB.nextDividend);

      // Reinvest quarterly dividend pool equally across companies at quarter-end prices
      const perCompany = divPool / 2;
      unitsA += perCompany / expectedPriceA;
      unitsB += perCompany / expectedPriceB;

      const res = resolveQuarter(state, pack, '2026-01-01T00:00:00Z');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
      expect(state.currentQuarter).toBe(q);
    }

    const expectedIndexValue = roundMoney(
      unitsA * expectedPriceA + unitsB * expectedPriceB,
    );

    expect(state.status).toBe('completed');
    expect(state.recapHistory).toHaveLength(16);
    expect(state.indexBenchmark.cash).toBe(0);
    expect(computeIndexValue(state)).toBe(expectedIndexValue);
  });
});

describe('Zustand store final-quarter flow with Opening Bell timing', () => {
  beforeEach(async () => {
    await db.installedPacks.clear();
    await db.activeRuns.clear();
    await db.completedDossier.clear();
    useAppStore.setState({
      isBootstrapping: true,
      isResolvingQuarter: false,
      bootError: null,
      screen: 'hub',
      installedPacks: [],
      activeRuns: [],
      completedDossier: [],
      currentRunId: null,
      latestRecap: null,
      tradeSheet: null,
      isImportModalOpen: false,
      isSettingsModalOpen: false,
      toastMessage: null,
    });
  });

  it('starts at Opening Bell (Q0), resolves all quarters cleanly, and transitions directly to completed summary on the final quarter', async () => {
    const totalQuarters = ch01Pack.rules.totalQuarters;
    const firstCompanyId = ch01Pack.companies[0]!.id;

    await useAppStore.getState().bootstrap();
    await useAppStore.getState().startChapter(ch01Pack.packId);

    const runId = useAppStore.getState().currentRunId!;
    const initialRun = useAppStore
      .getState()
      .activeRuns.find((r) => r.runId === runId)!;
    expect(initialRun.state.currentQuarter).toBe(0);
    expect(initialRun.state.currentEventCard).toBeNull();
    expect(useAppStore.getState().screen).toBe('board');

    // Queue an opening buy at initialPrice
    const buyRes = await useAppStore
      .getState()
      .submitTradeOrder(firstCompanyId, 'buy', 1);
    expect(buyRes.ok).toBe(true);

    // Play Q1 through totalQuarters - 1 (each ends on recap, then proceeds to board for reactive trading)
    for (let q = 1; q < totalQuarters; q += 1) {
      await useAppStore.getState().endCurrentQuarter();
      const s = useAppStore.getState();
      const run = s.activeRuns.find((r) => r.runId === runId)!;
      expect(s.screen).toBe('recap');
      expect(s.latestRecap?.quarter).toBe(q);
      expect(run.state.currentQuarter).toBe(q);
      expect(run.state.status).toBe('in_progress');

      await useAppStore.getState().proceedFromRecap();
      expect(useAppStore.getState().screen).toBe('board');
    }

    // Advance into final quarter: transitions to completed recap summary directly
    await useAppStore.getState().endCurrentQuarter();
    const finalState = useAppStore.getState();
    const completedRun = finalState.activeRuns.find((r) => r.runId === runId)!;
    expect(finalState.screen).toBe('recap');
    expect(finalState.latestRecap?.quarter).toBe(totalQuarters);
    expect(completedRun.state.currentQuarter).toBe(totalQuarters);
    expect(completedRun.state.status).toBe('completed');
    expect(completedRun.state.recapHistory).toHaveLength(totalQuarters);

    // Proceeding from final recap records the dossier and returns to hub (no dummy final trading turn)
    await useAppStore.getState().proceedFromRecap();
    expect(useAppStore.getState().screen).toBe('hub');
    expect(useAppStore.getState().completedDossier).toHaveLength(1);
    expect(useAppStore.getState().activeRuns).toHaveLength(0);
  });
});

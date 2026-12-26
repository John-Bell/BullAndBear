import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ch01Basics from '../packs/ch01-basics.json';
import {
  createInitialRunState,
  getMaxBuyQuantity,
  getPortfolioSummary,
  resolveQuarter,
  setQueuedOrder,
} from './engine';
import {
  FETCH_PACK_TIMEOUT_MS,
  MAX_PACK_BYTES,
  computePackSha256,
  fetchAndValidatePackFromUrl,
  validateHttpsPackUrl,
  validatePackBytes,
  validatePackString,
} from './schema';

afterEach(() => {
  vi.useRealTimers();
});

function cloneChapter1(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(ch01Basics)) as Record<string, unknown>;
}

describe('Chapter Pack Zod schema & security guardrails', () => {
  it('validates the built-in Chapter 1 pack and computes a deterministic SHA-256 digest', async () => {
    const raw = JSON.stringify(ch01Basics);
    const result1 = await validatePackString(raw);
    const result2 = await validatePackString(raw);

    expect(result1.ok).toBe(true);
    expect(result2.ok).toBe(true);
    if (!result1.ok || !result2.ok) return;

    expect(result1.data.pack.packId).toBe('ch01-basics');
    expect(result1.data.pack.rules.totalQuarters).toBe(
      ch01Basics.rules.totalQuarters,
    );
    expect(result1.data.pack.deck).toHaveLength(
      result1.data.pack.rules.totalQuarters,
    );
    expect(result1.data.pack.uiUnlocks).toEqual(ch01Basics.uiUnlocks);
    expect(result1.data.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result1.data.sha256).toBe(result2.data.sha256);

    const directHash = await computePackSha256(new TextEncoder().encode(raw));
    expect(result1.data.sha256).toBe(directHash);
  });

  it('strips unknown keys at top-level and nested objects', async () => {
    const payload = cloneChapter1();
    payload.injectedRoot = 'should-disappear';
    (payload.uiUnlocks as Record<string, unknown>).secretToggle = true;
    (payload.rules as Record<string, unknown>).cheatMode = true;
    ((payload.companies as Record<string, unknown>[])[0]!).extraField = 12345;
    ((payload.deck as Record<string, unknown>[])[0]!).unexpectedKey = 'nope';

    const outcome = await validatePackString(JSON.stringify(payload));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const clean = outcome.data.pack as Record<string, unknown>;
    expect('injectedRoot' in clean).toBe(false);
    expect('secretToggle' in (clean.uiUnlocks as Record<string, unknown>)).toBe(
      false,
    );
    expect('cheatMode' in (clean.rules as Record<string, unknown>)).toBe(false);
    expect(
      'extraField' in
        ((clean.companies as Record<string, unknown>[])[0] ?? {}),
    ).toBe(false);
    expect(
      'unexpectedKey' in ((clean.deck as Record<string, unknown>[])[0] ?? {}),
    ).toBe(false);
  });

  it('rejects packs exceeding the 200 KB size cap', async () => {
    const oversized = new Uint8Array(MAX_PACK_BYTES + 1).fill(0x20);
    const outcome = await validatePackBytes(oversized);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/200 KB/i);
  });

  it('enforces the 200 KB cap using actual UTF-8 byte length rather than string.length', async () => {
    // '£' is 1 JS UTF-16 code unit (string.length === 1) but 2 bytes in UTF-8.
    // 140,000 '£' chars -> string.length < 200,000, UTF-8 byteLength > 280,000 (> 204,800).
    const multiByteString = `{"pad":"${'£'.repeat(140_000)}"}`;
    expect(multiByteString.length).toBeLessThan(MAX_PACK_BYTES);
    expect(new TextEncoder().encode(multiByteString).byteLength).toBeGreaterThan(
      MAX_PACK_BYTES,
    );

    const outcome = await validatePackString(multiByteString);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toMatch(/200 KB/i);
    }
  });

  it('rejects malformed JSON', async () => {
    const outcome = await validatePackString('{ "packId": "broken", ');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/not valid JSON/i);
  });

  it('rejects out-of-bounds totalQuarters (< 4 or > 40)', async () => {
    const tooShort = cloneChapter1();
    (tooShort.rules as Record<string, unknown>).totalQuarters = 3;
    tooShort.deck = (tooShort.deck as unknown[]).slice(0, 3);
    const shortOutcome = await validatePackString(JSON.stringify(tooShort));
    expect(shortOutcome.ok).toBe(false);

    const tooLong = cloneChapter1();
    (tooLong.rules as Record<string, unknown>).totalQuarters = 41;
    const longOutcome = await validatePackString(JSON.stringify(tooLong));
    expect(longOutcome.ok).toBe(false);
  });

  it('enforces referential integrity: rejects duplicate company IDs and unknown companyId references in deck cards', async () => {
    const duplicateCompanies = cloneChapter1();
    const companies = duplicateCompanies.companies as Array<Record<string, unknown>>;
    companies[1] = { ...companies[1], id: companies[0]!.id };
    const dupOutcome = await validatePackString(JSON.stringify(duplicateCompanies));
    expect(dupOutcome.ok).toBe(false);
    if (!dupOutcome.ok) {
      expect(dupOutcome.error).toMatch(/duplicate company id/i);
    }

    const unknownRef = cloneChapter1();
    const deck = unknownRef.deck as Array<{
      companyReports: Array<Record<string, unknown>>;
    }>;
    deck[0]!.companyReports[0]!.companyId = 'phantom-corp';
    const refOutcome = await validatePackString(JSON.stringify(unknownRef));
    expect(refOutcome.ok).toBe(false);
    if (!refOutcome.ok) {
      expect(refOutcome.error).toMatch(/unknown companyId/i);
    }
  });

  it('strips __proto__, constructor, and prototype keys cleanly without mutating Object.prototype', async () => {
    const baseJson = JSON.stringify(ch01Basics);
    // Inject raw JSON prototype pollution payloads at both root and nested uiUnlocks
    const pollutedJson = baseJson
      .replace(
        '"schemaVersion":1,',
        '"schemaVersion":1,"__proto__":{"pollutedRoot":true},"constructor":{"prototype":{"pollutedCtor":true}},"prototype":{"pollutedProto":true},',
      )
      .replace(
        /"showMarketMood":(true|false),/,
        '"showMarketMood":$1,"__proto__":{"pollutedNested":true},',
      );

    const outcome = await validatePackString(pollutedJson);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const clean = outcome.data.pack as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean, 'prototype')).toBe(false);
    expect(
      Object.prototype.hasOwnProperty.call(clean.uiUnlocks, '__proto__'),
    ).toBe(false);

    // Ensure Object.prototype was not mutated
    const probe: Record<string, unknown> = {};
    expect(probe.pollutedRoot).toBeUndefined();
    expect(probe.pollutedCtor).toBeUndefined();
    expect(probe.pollutedProto).toBeUndefined();
    expect(probe.pollutedNested).toBeUndefined();
  });

  it('rejects HTML/SVG tags, script/data URIs, mixed-case bypasses, and external URLs inside pack strings', async () => {
    const htmlInjection = cloneChapter1();
    htmlInjection.description = 'Learn investing <script>alert(1)</script>';
    expect((await validatePackString(JSON.stringify(htmlInjection))).ok).toBe(
      false,
    );

    const svgInjection = cloneChapter1();
    ((svgInjection.companies as Record<string, unknown>[])[0]!).name =
      'Albion <svg onload=alert(1)>';
    expect((await validatePackString(JSON.stringify(svgInjection))).ok).toBe(
      false,
    );

    const urlInjection = cloneChapter1();
    ((urlInjection.companies as Record<string, unknown>[])[0]!).summary =
      'See logo at https://evil.example/tracker.png';
    expect((await validatePackString(JSON.stringify(urlInjection))).ok).toBe(
      false,
    );

    const httpInjection = cloneChapter1();
    httpInjection.description = 'Visit http://insecure.example/pack';
    expect((await validatePackString(JSON.stringify(httpInjection))).ok).toBe(
      false,
    );

    const jsUriInjection = cloneChapter1();
    jsUriInjection.title = 'Click javascript:alert(1)';
    expect((await validatePackString(JSON.stringify(jsUriInjection))).ok).toBe(
      false,
    );

    const mixedCaseJsInjection = cloneChapter1();
    mixedCaseJsInjection.description = 'Try JaVaScRiPt:alert(1) now';
    expect(
      (await validatePackString(JSON.stringify(mixedCaseJsInjection))).ok,
    ).toBe(false);

    const dataUriInjection = cloneChapter1();
    dataUriInjection.description = 'Inline data:text/html;base64,PHNjcmlwdD4=';
    expect((await validatePackString(JSON.stringify(dataUriInjection))).ok).toBe(
      false,
    );
  });

  it('enforces https:// only for remote pack URLs and rejects http, javascript, data, and mixed-case bypasses', () => {
    expect(validateHttpsPackUrl('https://packs.example.com/ch02.json').ok).toBe(
      true,
    );
    expect(validateHttpsPackUrl('http://packs.example.com/ch02.json').ok).toBe(
      false,
    );
    expect(validateHttpsPackUrl('file:///etc/passwd').ok).toBe(false);
    expect(validateHttpsPackUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateHttpsPackUrl('JaVaScRiPt:alert(1)').ok).toBe(false);
    expect(
      validateHttpsPackUrl('data:application/json,{"packId":"evil"}').ok,
    ).toBe(false);
    expect(
      validateHttpsPackUrl('https://user:pass@packs.example.com/ch02.json').ok,
    ).toBe(false);
  });

  it('fetches and validates remote HTTPS packs while enforcing the 200 KB stream limit', async () => {
    const validRaw = JSON.stringify(ch01Basics);
    const mockOkFetch: typeof fetch = async () =>
      new Response(validRaw, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });

    const okOutcome = await fetchAndValidatePackFromUrl(
      'https://packs.example.com/ch01.json',
      mockOkFetch,
    );
    expect(okOutcome.ok).toBe(true);

    const hugePayload = 'a'.repeat(MAX_PACK_BYTES + 1024);
    const mockOversizedFetch: typeof fetch = async () =>
      new Response(hugePayload, { status: 200 });

    const oversizedOutcome = await fetchAndValidatePackFromUrl(
      'https://packs.example.com/huge.json',
      mockOversizedFetch,
    );
    expect(oversizedOutcome.ok).toBe(false);
    if (!oversizedOutcome.ok) {
      expect(oversizedOutcome.error).toMatch(/200 KB/i);
    }
  });

  it('rejects packs with deck shorter than totalQuarters, or with missing/duplicate companyId in companyReports', async () => {
    // 1. Deck shorter than rules.totalQuarters
    const shortDeck = cloneChapter1();
    shortDeck.deck = (shortDeck.deck as unknown[]).slice(0, -1);
    const shortDeckOutcome = await validatePackString(JSON.stringify(shortDeck));
    expect(shortDeckOutcome.ok).toBe(false);
    if (!shortDeckOutcome.ok) {
      expect(shortDeckOutcome.error).toMatch(/deck length/i);
    }

    // 2. Quarter missing a company defined in companies
    const missingCompanyReport = cloneChapter1();
    const deckMissing = missingCompanyReport.deck as Array<{
      companyReports: Array<Record<string, unknown>>;
    }>;
    deckMissing[0]!.companyReports = deckMissing[0]!.companyReports.slice(1);
    const missingOutcome = await validatePackString(
      JSON.stringify(missingCompanyReport),
    );
    expect(missingOutcome.ok).toBe(false);
    if (!missingOutcome.ok) {
      expect(missingOutcome.error).toMatch(/missing company report/i);
    }

    // 3. Quarter with duplicate companyId entries in companyReports
    const duplicateReport = cloneChapter1();
    const deckDup = duplicateReport.deck as Array<{
      companyReports: Array<Record<string, unknown>>;
    }>;
    deckDup[0]!.companyReports[1] = { ...deckDup[0]!.companyReports[0]! };
    const dupOutcome = await validatePackString(
      JSON.stringify(duplicateReport),
    );
    expect(dupOutcome.ok).toBe(false);
    if (!dupOutcome.ok) {
      expect(dupOutcome.error).toMatch(/duplicate report/i);
    }
  });

  it('aborts stalled remote pack fetches after the 10-second timeout', async () => {
    vi.useFakeTimers();

    const stalledFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const pending = fetchAndValidatePackFromUrl(
      'https://packs.example.com/slow.json',
      stalledFetch,
    );

    await vi.advanceTimersByTimeAsync(FETCH_PACK_TIMEOUT_MS + 10);
    const outcome = await pending;
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toMatch(/timed out/i);
    }
  });

  it('blocks https:// to http:// redirect downgrades, non-200 HTTP statuses, and returns a friendly CORS error', async () => {
    // 1. HTTPS -> HTTP downgrade redirect
    const downgradeFetch: typeof fetch = async () => {
      const res = new Response(JSON.stringify(ch01Basics), { status: 200 });
      Object.defineProperty(res, 'url', {
        value: 'http://insecure.example.com/ch01.json',
      });
      return res;
    };
    const downgradeOutcome = await fetchAndValidatePackFromUrl(
      'https://packs.example.com/redirect.json',
      downgradeFetch,
    );
    expect(downgradeOutcome.ok).toBe(false);
    if (!downgradeOutcome.ok) {
      expect(downgradeOutcome.error).toMatch(/non-HTTPS|insecure/i);
    }

    // 2. Non-200 HTTP status
    const notFoundFetch: typeof fetch = async () =>
      new Response('Not Found', { status: 404 });
    const notFoundOutcome = await fetchAndValidatePackFromUrl(
      'https://packs.example.com/missing.json',
      notFoundFetch,
    );
    expect(notFoundOutcome.ok).toBe(false);
    if (!notFoundOutcome.ok) {
      expect(notFoundOutcome.error).toMatch(/HTTP 404/i);
    }

    // 3. CORS / network TypeError -> clear user-friendly message
    const corsFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    const corsOutcome = await fetchAndValidatePackFromUrl(
      'https://packs.example.com/cors-blocked.json',
      corsFetch,
    );
    expect(corsOutcome.ok).toBe(false);
    if (!corsOutcome.ok) {
      expect(corsOutcome.error).toMatch(
        /blocked direct loading.*Upload JSON/i,
      );
    }
  });
});

describe('external chapter packs (packs/*.json)', () => {
  it('validates all packs in packs/ against ChapterPackSchema and verifies clean full-chapter engine resolution', async () => {
    const packsDir = path.resolve(process.cwd(), 'packs');
    const files = fs
      .readdirSync(packsDir)
      .filter((f) => f.endsWith('.json'))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(5);

    for (const file of files) {
      const raw = fs.readFileSync(path.join(packsDir, file), 'utf8');
      const outcome = await validatePackString(raw);
      expect(outcome.ok, `${file} failed validation`).toBe(true);
      if (!outcome.ok) continue;

      const { pack } = outcome.data;
      expect(pack.rules.payCashInterest).toBe(true);

      // Simulate every single-company DRIP run and verify no robotic 0.0% max drawdown
      // on non-cash equities across 16 quarters
      for (const company of pack.companies) {
        let state = createInitialRunState(pack, `sim-${pack.packId}-${company.id}`);
        for (let q = 1; q <= pack.rules.totalQuarters; q += 1) {
          const maxQty = getMaxBuyQuantity(state, company.id, true);
          if (maxQty > 0) {
            const ord = setQueuedOrder(state, {
              companyId: company.id,
              side: 'buy',
              quantity: maxQty,
            });
            expect(ord.ok).toBe(true);
            if (ord.ok) state = ord.value;
          }
          const resolved = resolveQuarter(state, pack);
          expect(resolved.ok).toBe(true);
          if (!resolved.ok) return;
          state = resolved.value.state;
        }
        const summary = getPortfolioSummary(state);
        expect(
          summary.maxDrawdownPct,
          `${file} -> ${company.id} should have a real drawdown (< 0%)`,
        ).toBeLessThan(0);
      }
    }
  });
});

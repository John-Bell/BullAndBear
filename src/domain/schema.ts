import { z } from 'zod';

export const PACK_SCHEMA_VERSION = 1 as const;
export const MAX_PACK_BYTES = 200 * 1024; // 200 KB hard limit
export const FETCH_PACK_TIMEOUT_MS = 10_000; // 10 second network timeout

const SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SEMVER_REGEX = /^\d+\.\d+\.\d+$/;
const FORBIDDEN_HTML_REGEX = /[<>]/;
const FORBIDDEN_URI_SCHEME_REGEX = /\b(?:javascript|vbscript|data)\s*:/i;
const FORBIDDEN_URL_REGEX = /(?:https?:\/\/|\/\/)/i;

function safePlainText(minLength: number, maxLength: number) {
  return z
    .string()
    .trim()
    .min(minLength)
    .max(maxLength)
    .refine(
      (val) => !FORBIDDEN_HTML_REGEX.test(val),
      'HTML or SVG angle brackets are not allowed in pack text.',
    )
    .refine(
      (val) => !FORBIDDEN_URI_SCHEME_REGEX.test(val),
      'Script or data URIs are not allowed in pack text.',
    )
    .refine(
      (val) => !FORBIDDEN_URL_REGEX.test(val),
      'External URLs are not allowed in pack text.',
    );
}

export const UiUnlocksSchema = z
  .object({
    showMarketMood: z.boolean(),
    showPE: z.boolean(),
    showMacroDials: z.boolean(),
  })
  .strip();

export const PackRulesSchema = z
  .object({
    totalQuarters: z.number().int().min(4).max(40),
    startingCash: z.number().finite().min(100).max(1_000_000),
    currencySymbol: z.enum(['£', '$', '€']).default('£'),
    buyFeeBps: z.number().finite().min(0).max(500).default(0),
    sellFeeBps: z.number().finite().min(0).max(500).default(0),
    payCashInterest: z.boolean().default(false),
  })
  .strip();

export const CompanyDefinitionSchema = z
  .object({
    id: z.string().regex(SLUG_REGEX, 'Company id must be a lowercase slug.'),
    name: safePlainText(2, 64),
    sector: safePlainText(2, 32),
    initialPrice: z.number().finite().min(1).max(10_000),
    quarterlyDividend: z.number().finite().min(0).max(1_000),
    initialPE: z.number().finite().min(1).max(500).optional(),
    summary: safePlainText(4, 240),
  })
  .strip();

export const MacroSnapshotSchema = z
  .object({
    inflationPct: z.number().finite().min(-10).max(50),
    inflationTrend: z.enum(['up', 'flat', 'down']).default('flat'),
    interestRatePct: z.number().finite().min(0).max(30),
  })
  .strip();

export const EventCardSchema = z
  .object({
    id: z.string().regex(SLUG_REGEX, 'Event id must be a lowercase slug.'),
    category: safePlainText(2, 36),
    headline: safePlainText(4, 120),
    summary: safePlainText(4, 280),
    whyItMoved: safePlainText(4, 360),
    recapLine: safePlainText(4, 140).optional(),
  })
  .strip();

export const CompanyQuarterReportSchema = z
  .object({
    companyId: z
      .string()
      .regex(SLUG_REGEX, 'companyId must be a lowercase slug.'),
    previewReport: safePlainText(4, 240),
    priceChangePct: z.number().finite().min(-60).max(150),
    nextDividend: z.number().finite().min(0).max(1_000).optional(),
    nextPE: z.number().finite().min(1).max(500).optional(),
    whyItMoved: safePlainText(4, 360),
  })
  .strip();

export const QuarterDeckCardSchema = z
  .object({
    quarter: z.number().int().min(1).max(40),
    marketMood: z.enum(['bull', 'neutral', 'bear']),
    macro: MacroSnapshotSchema.optional(),
    eventCard: EventCardSchema,
    companyReports: z.array(CompanyQuarterReportSchema).min(2).max(12),
  })
  .strip();

export const ChapterPackSchema = z
  .object({
    schemaVersion: z.literal(PACK_SCHEMA_VERSION),
    packId: z
      .string()
      .regex(SLUG_REGEX, 'packId must be a lowercase slug (2-64 chars).'),
    packVersion: z
      .string()
      .regex(SEMVER_REGEX, 'packVersion must use semantic versioning (e.g. 1.0.0).'),
    chapterNumber: z.number().int().min(1).max(99).optional(),
    title: safePlainText(2, 100),
    subtitle: safePlainText(2, 120).optional(),
    description: safePlainText(4, 320),
    conceptsUnlocked: z.array(safePlainText(2, 48)).max(8).default([]),
    uiUnlocks: UiUnlocksSchema,
    rules: PackRulesSchema,
    companies: z.array(CompanyDefinitionSchema).min(2).max(12),
    deck: z.array(QuarterDeckCardSchema).min(4).max(40),
  })
  .strip()
  .superRefine((pack, ctx) => {
    const companyIds = new Set<string>();
    for (let i = 0; i < pack.companies.length; i += 1) {
      const company = pack.companies[i]!;
      if (companyIds.has(company.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['companies', i, 'id'],
          message: `Duplicate company id "${company.id}".`,
        });
      }
      companyIds.add(company.id);
    }

    if (pack.deck.length !== pack.rules.totalQuarters) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deck'],
        message: `Deck length (${pack.deck.length}) must match rules.totalQuarters (${pack.rules.totalQuarters}).`,
      });
    }

    for (let qIdx = 0; qIdx < pack.deck.length; qIdx += 1) {
      const card = pack.deck[qIdx]!;
      const expectedQuarter = qIdx + 1;
      if (card.quarter !== expectedQuarter) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['deck', qIdx, 'quarter'],
          message: `Expected quarter ${expectedQuarter}, got ${card.quarter}.`,
        });
      }

      const seenInQuarter = new Set<string>();
      for (let rIdx = 0; rIdx < card.companyReports.length; rIdx += 1) {
        const report = card.companyReports[rIdx]!;
        if (!companyIds.has(report.companyId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deck', qIdx, 'companyReports', rIdx, 'companyId'],
            message: `Unknown companyId "${report.companyId}" in quarter ${card.quarter}.`,
          });
        }
        if (seenInQuarter.has(report.companyId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deck', qIdx, 'companyReports', rIdx, 'companyId'],
            message: `Duplicate report for "${report.companyId}" in quarter ${card.quarter}.`,
          });
        }
        seenInQuarter.add(report.companyId);
      }

      for (const companyId of companyIds) {
        if (!seenInQuarter.has(companyId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deck', qIdx, 'companyReports'],
            message: `Missing company report for "${companyId}" in quarter ${card.quarter}.`,
          });
        }
      }
    }
  });

export type UiUnlocks = z.infer<typeof UiUnlocksSchema>;
export type PackRules = z.infer<typeof PackRulesSchema>;
export type CompanyDefinition = z.infer<typeof CompanyDefinitionSchema>;
export type MacroSnapshot = z.infer<typeof MacroSnapshotSchema>;
export type EventCard = z.infer<typeof EventCardSchema>;
export type CompanyQuarterReport = z.infer<typeof CompanyQuarterReportSchema>;
export type QuarterDeckCard = z.infer<typeof QuarterDeckCardSchema>;
export type ChapterPack = z.infer<typeof ChapterPackSchema>;

export interface ValidatedPackResult {
  pack: ChapterPack;
  sha256: string;
  byteLength: number;
}

export type PackValidationOutcome =
  | { ok: true; data: ValidatedPackResult }
  | { ok: false; error: string; issues?: string[] };

export async function computePackSha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  const hashArray = Array.from(new Uint8Array(digest));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function validatePackBytes(
  rawBytes: Uint8Array,
): Promise<PackValidationOutcome> {
  if (rawBytes.byteLength === 0) {
    return { ok: false, error: 'Pack file is empty.' };
  }
  if (rawBytes.byteLength > MAX_PACK_BYTES) {
    return {
      ok: false,
      error: `Pack exceeds the ${Math.round(MAX_PACK_BYTES / 1024)} KB size limit (${Math.ceil(rawBytes.byteLength / 1024)} KB received).`,
    };
  }

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return { ok: false, error: 'Pack file must be valid UTF-8 text.' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Pack file is not valid JSON.' };
  }

  const parsed = ChapterPackSchema.safeParse(parsedJson);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((issue) => {
        const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
        return `${path}${issue.message}`;
      });
    return {
      ok: false,
      error: issues[0] ?? 'Chapter pack failed schema validation.',
      issues,
    };
  }

  const sha256 = await computePackSha256(rawBytes);
  return {
    ok: true,
    data: {
      pack: parsed.data,
      sha256,
      byteLength: rawBytes.byteLength,
    },
  };
}

export async function validatePackString(
  rawJson: string,
): Promise<PackValidationOutcome> {
  const bytes = new TextEncoder().encode(rawJson);
  return validatePackBytes(bytes);
}

export function validateHttpsPackUrl(
  rawUrl: string,
): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter a pack URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid URL starting with https://.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only secure https:// URLs are allowed for Chapter Packs.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'Pack URLs must not contain embedded credentials.',
    };
  }

  return { ok: true, url: parsed };
}

export async function fetchAndValidatePackFromUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = FETCH_PACK_TIMEOUT_MS,
): Promise<PackValidationOutcome> {
  const urlCheck = validateHttpsPackUrl(rawUrl);
  if (!urlCheck.ok) {
    return { ok: false, error: urlCheck.error };
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetchImpl(urlCheck.url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        mode: 'cors',
        credentials: 'omit',
        signal: controller.signal,
      });
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return {
          ok: false,
          error:
            'Request timed out after 10 seconds. Check the URL or download the .json file and use Upload JSON instead.',
        };
      }
      return {
        ok: false,
        error:
          'This server blocked direct loading. Download the .json file and use Upload JSON instead.',
      };
    }

    // Block https:// -> http:// (or any non-HTTPS) redirect downgrades
    if (response.url && !response.url.startsWith('https://')) {
      return {
        ok: false,
        error:
          'Remote pack redirected to an insecure (non-HTTPS) URL and was blocked.',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: `Server returned HTTP ${response.status} while fetching the pack.`,
      };
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_PACK_BYTES) {
        return {
          ok: false,
          error: `Remote pack exceeds the ${Math.round(MAX_PACK_BYTES / 1024)} KB size limit.`,
        };
      }
    }

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_PACK_BYTES) {
              await reader.cancel();
              return {
                ok: false,
                error: `Remote pack exceeds the ${Math.round(MAX_PACK_BYTES / 1024)} KB size limit.`,
              };
            }
            chunks.push(value);
          }
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return {
            ok: false,
            error:
              'Request timed out after 10 seconds. Check the URL or download the .json file and use Upload JSON instead.',
          };
        }
        return {
          ok: false,
          error:
            'This server blocked direct loading. Download the .json file and use Upload JSON instead.',
        };
      }

      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return validatePackBytes(combined);
    }

    const buffer = await response.arrayBuffer();
    return validatePackBytes(new Uint8Array(buffer));
  } finally {
    clearTimeout(timeoutHandle);
  }
}

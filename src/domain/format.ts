export function formatMoney(
  amount: number,
  symbol = '£',
  decimals = 2,
): string {
  const safe = Object.is(amount, -0) ? 0 : amount;
  const sign = safe < 0 ? '-' : '';
  const formatted = Math.abs(safe).toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${symbol}${formatted}`;
}

export function formatWholeMoney(amount: number, symbol = '£'): string {
  return formatMoney(Math.round(amount), symbol, 0);
}

export function formatSignedMoney(
  amount: number,
  symbol = '£',
  decimals = 0,
): string {
  const safe = Object.is(amount, -0) ? 0 : amount;
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : '';
  const formatted = Math.abs(safe).toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${symbol}${formatted}`;
}

export function formatSignedPct(pct: number, decimals = 1): string {
  const safe = Object.is(pct, -0) ? 0 : pct;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(decimals)}%`;
}

export function formatShares(count: number): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'share' : 'shares'}`;
}

export function formatQuarterLabel(quarter: number): string {
  if (!Number.isFinite(quarter) || quarter <= 0) {
    return 'Opening';
  }
  const normalized = Math.floor(quarter);
  const year = Math.floor((normalized - 1) / 4) + 1;
  const quarterInYear = ((normalized - 1) % 4) + 1;
  return `Q${quarterInYear} · Year ${year}`;
}

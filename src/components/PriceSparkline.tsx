interface PriceSparklineProps {
  prices: readonly number[];
  width?: number;
  height?: number;
}

export function PriceSparkline({
  prices,
  width = 72,
  height = 24,
}: PriceSparklineProps) {
  if (prices.length < 2) return null;

  const first = prices[0]!;
  const last = prices[prices.length - 1]!;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min;

  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = prices.map((p, idx) => {
    const x = padX + (idx / (prices.length - 1)) * innerW;
    const y =
      span > 1e-6
        ? padY + innerH - ((p - min) / span) * innerH
        : padY + innerH / 2;
    return { x, y };
  });

  const polylinePoints = points
    .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const startY = points[0]!.y;
  const endPt = points[points.length - 1]!;
  const strokeClass =
    last > first
      ? 'text-primary'
      : last < first
        ? 'text-error'
        : 'text-on-surface-muted';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`${strokeClass} overflow-visible shrink-0`}
      aria-hidden="true"
    >
      <line
        x1={padX}
        y1={startY}
        x2={width - padX}
        y2={startY}
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />
      <circle cx={endPt.x} cy={endPt.y} r="2.25" fill="currentColor" />
    </svg>
  );
}

export interface Point {
  month: number;
  value: number;
}

/**
 * Geometric interpolation: v0 × (v1 ÷ v0)^fraction.
 * After the last point the path grows at `growthAfter` a year, or, when that is
 * not given, carries on at the rate of the last segment (as the workbook does).
 */
export function geometricPath(points: readonly Point[], month: number, growthAfter?: number): number {
  const last = points[points.length - 1];
  if (!last) throw new Error('A path needs at least one point');
  if (growthAfter !== undefined && (month > last.month || points.length === 1)) {
    return last.value * (1 + growthAfter) ** ((month - last.month) / 12);
  }
  if (points.length === 1) return last.value;
  let i = 0;
  while (i < points.length - 2 && points[i + 1]!.month <= month) i++;
  const a = points[i]!;
  const b = points[i + 1]!;
  return a.value * (b.value / a.value) ** ((month - a.month) / (b.month - a.month));
}

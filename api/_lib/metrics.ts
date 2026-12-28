import { metric } from '@vercel/functions';

export function emitMetric(
  name: string,
  value: number,
  tags?: Record<string, string>
): void {
  try {
    metric(name, value, tags);
  } catch {
    // Safe no-op outside Vercel Functions runtime
  }
}

export function formatMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

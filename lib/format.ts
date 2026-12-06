export function formatKm(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`;
  const kilometres = metres / 1000;
  if (kilometres < 100) return `${kilometres.toFixed(1)} km`;
  return `${Math.round(kilometres)} km`;
}

export function formatMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

export function formatRating(rating: number): string {
  return rating.toFixed(1);
}

export function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}
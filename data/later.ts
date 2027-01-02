/** When to come back, if the server says so: in seconds, or as a date. */
export function later(after: string | null): string {
  const n = after === null ? NaN : /^\d+$/.test(after.trim()) ? Number(after) : Math.ceil((Date.parse(after) - Date.now()) / 1000);
  return Number.isNaN(n) || n <= 0 ? "; try again in a few minutes" : n < 120 ? `; try again in ${n} seconds` : n < 7200 ? `; try again in ${Math.ceil(n / 60)} minutes` : `; try again in ${Math.ceil(n / 3600)} hours`;
}

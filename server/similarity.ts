export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  const la = a.length, lb = b.length;
  if (!la || !lb) return 0;
  const range = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
  const ma = new Uint8Array(la), mb = new Uint8Array(lb);
  let m = 0;
  for (let i = 0; i < la; i++) {
    const lo = Math.max(0, i - range), hi = Math.min(lb - 1, i + range);
    for (let j = lo; j <= hi; j++) {
      if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = 1; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < la; i++) {
    if (!ma[i]) continue;
    while (!mb[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (m / la + m / lb + (m - t / 2) / m) / 3;
  let p = 0;
  while (p < 4 && p < la && p < lb && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
}

/** Fuzzy token-set similarity: each token credited with its best Jaro-Winkler partner (>= 0.9). */
export function tokenSet(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const best = (x: string[], y: string[]) =>
    x.reduce((s, t) => {
      let m = 0;
      for (const u of y) { const v = t === u ? 1 : jaroWinkler(t, u); if (v > m) m = v; }
      return s + (m >= 0.9 ? m : 0);
    }, 0);
  return (best(a, b) + best(b, a)) / (a.length + b.length);
}

/** Name score used to accept a register match (>= 0.92). */
export function nameScore(aTokens: string[], aNsq: string, bTokens: string[], bNsq: string): number {
  if (aNsq === bNsq) return 1;
  return 0.5 * tokenSet(aTokens, bTokens) + 0.5 * jaroWinkler(aNsq, bNsq);
}

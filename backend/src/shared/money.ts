/** Money is a whole number of paise. Decimals (quantities, percentages) stay text, so nothing passes through a float. */
export type Paise = number;

function whole(value: Paise): bigint {
  if (!Number.isSafeInteger(value)) throw new Error("Amounts must be whole paise within the safe range");
  return BigInt(value);
}
function back(value: bigint): Paise {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Amount is too large to handle exactly");
  return n;
}
function decimal(text: string): { value: bigint; scale: bigint } {
  const m = /^(-?)(\d{1,15})(?:\.(\d{1,8}))?$/.exec(text);
  if (!m) throw new Error("Not a decimal number");
  const fraction = m[3] ?? "";
  const value = BigInt(m[2]! + fraction);
  return { value: m[1] ? -value : value, scale: 10n ** BigInt(fraction.length) };
}
/** Rounds half up, away from zero, so a reversal is always the exact opposite. */
function divide(a: bigint, b: bigint): bigint {
  const negative = a < 0n !== b < 0n, x = a < 0n ? -a : a, y = b < 0n ? -b : b;
  const q = (2n * x + y) / (2n * y);
  return negative ? -q : q;
}

export function multiply(amount: Paise, by: string): Paise {
  const d = decimal(by);
  return back(divide(whole(amount) * d.value, d.scale));
}
export function percentOf(amount: Paise, percent: string): Paise {
  const d = decimal(percent);
  return back(divide(whole(amount) * d.value, d.scale * 100n));
}
export const sumPaise = (amounts: Paise[]): Paise => back(amounts.reduce((t, a) => t + whole(a), 0n));

export function splitTax(net: Paise, ratePercent: string, mode: "exclusive" | "inclusive"): { taxable: Paise; tax: Paise; total: Paise } {
  if (mode === "exclusive") {
    const tax = percentOf(net, ratePercent);
    return { taxable: net, tax, total: sumPaise([net, tax]) };
  }
  const rate = decimal(ratePercent), hundred = 100n * rate.scale;
  const taxable = back(divide(whole(net) * hundred, hundred + rate.value));
  return { taxable, tax: net - taxable, total: net };
}

/** Splits an amount by weight. The parts always add up to the amount. */
export function allocate(amount: Paise, weights: Paise[]): Paise[] {
  const total = weights.reduce((t, w) => t + whole(w), 0n);
  if (total === 0n) return weights.map(() => 0);
  const parts = weights.map((w) => (whole(amount) * whole(w)) / total);
  let left = whole(amount) - parts.reduce((t, p) => t + p, 0n);
  const step = left < 0n ? -1n : 1n;
  for (let i = 0; left !== 0n; i = (i + 1) % parts.length) {
    if (weights[i] === 0) continue;
    parts[i] = parts[i]! + step;
    left -= step;
  }
  return parts.map(back);
}

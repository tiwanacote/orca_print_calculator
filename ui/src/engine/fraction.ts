// Exact parts of a plate or of a day. Pure.
/** `num / den`, reduced. */
export type Fraction = { num: bigint; den: bigint };

export const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a; };
export const addFraction = (x: Fraction | undefined, y: Fraction): Fraction => {
  const num = x ? x.num * y.den + y.num * x.den : y.num, den = x ? x.den * y.den : y.den, d = gcd(num, den) || 1n;
  return { num: num / d, den: den / d };
};
/** `f` of an amount, rounded up. */
export const ceilOf = (f: Fraction, amount: number): number => Number((f.num * BigInt(amount) + f.den - 1n) / f.den);
export const toNumber = (f: Fraction): number => Number(f.num) / Number(f.den);

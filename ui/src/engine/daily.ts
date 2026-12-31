// What a printer makes in a day. While somebody is there the plate is changed as soon as it ends, so every hour counts. With nobody
// there only the plate that was left printing counts: a wide, low piece fills its plate with a few pieces and leaves the rest of the
// night empty. A piece is measured by the part of a printer's day it takes, so parts of different plates add up. Pure.
/** Hours of a day, in seconds: with somebody to change the plate, and with nobody. */
export type Workday = { attendedS: number; unattendedS: number };
/** `goalMinor`: the profit each printer is asked to make a day; 0 = none, and the quote's markup sets the prices. */
export type QuoteDay = Workday & { goalMinor: number };
export const DAY_S = 86_400;

/** Seconds a printer works in a day when it prints this plate over and over. */
export const workedSeconds = (d: Workday, plateS: number): number => d.attendedS + Math.min(plateS, d.unattendedS);

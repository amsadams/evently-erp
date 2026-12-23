import { differenceInCalendarDays, parseISO } from "date-fns";
import type { Money, RentalBooking } from "@/types";

/** Hire is charged per calendar day, counting both the first and the last day. */
export const rentalDays = (from: string, to: string) => Math.max(1, differenceInCalendarDays(parseISO(to), parseISO(from)) + 1);

export const rentalTotal = (lines: { qty: number; rate: Money }[], from: string, to: string): Money => lines.reduce((s, l) => s + l.qty * l.rate, 0) * rentalDays(from, to);
export const bookingTotal = (b: RentalBooking): Money => rentalTotal(b.lines, b.from, b.to);

/** Fewest free units on any day of the period, given the committed periods. */
export function freeInPeriod(stock: number, busy: { from: string; to: string; qty: number }[], from: string, to: string): number {
  return Math.max(0, stock - busy.filter((b) => b.from <= to && b.to >= from).reduce((s, b) => s + b.qty, 0));
}

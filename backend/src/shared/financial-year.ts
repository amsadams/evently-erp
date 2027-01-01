/** "2026-27" for any date from 1 April 2026 to 31 March 2027. Takes a business date, never "now". */
export function financialYearOf(date: string): string {
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 4 ? 1 : 0);
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
}
/** Today in India, where every company using Evently keeps its books. */
export const todayInIndia = (now = new Date()): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

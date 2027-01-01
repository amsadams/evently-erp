/** The Indian financial year (April to March) containing `now`, or one `back` years earlier. */
export function financialYear(now: Date, back = 0): { from: string; to: string } {
  const y = now.getFullYear() - (now.getMonth() < 3 ? 1 : 0) - back;
  return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
}

/**
 * China A-Share Market Holiday Calendar (2025 - 2028).
 * Note: A-share exchanges (SSE / SZSE) are ALWAYS closed on Saturdays & Sundays
 * (including statutory makeup workdays) as well as statutory holiday weekdays.
 */

function expandDateRange(startYmd: string, endYmd: string): string[] {
  const s = new Date(
    Number(startYmd.slice(0, 4)),
    Number(startYmd.slice(4, 6)) - 1,
    Number(startYmd.slice(6, 8))
  );
  const e = new Date(
    Number(endYmd.slice(0, 4)),
    Number(endYmd.slice(4, 6)) - 1,
    Number(endYmd.slice(6, 8))
  );
  const out: string[] = [];
  const cur = new Date(s.getTime());
  while (cur <= e) {
    out.push(formatDateCompact(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function formatDateCompact(d: Date): string {
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

const CN_MARKET_HOLIDAY_RANGES: Array<[string, string]> = [
  // 2025
  ["20250101", "20250101"], // 元旦
  ["20250128", "20250204"], // 春节
  ["20250404", "20250406"], // 清明
  ["20250501", "20250505"], // 劳动节
  ["20250531", "20250602"], // 端午
  ["20251001", "20251008"], // 国庆 & 中秋

  // 2026
  ["20260101", "20260103"], // 元旦
  ["20260215", "20260223"], // 春节
  ["20260404", "20260406"], // 清明
  ["20260501", "20260505"], // 劳动节
  ["20260619", "20260621"], // 端午
  ["20260925", "20260927"], // 中秋
  ["20261001", "20261007"], // 国庆

  // 2027
  ["20270101", "20270103"], // 元旦
  ["20270205", "20270212"], // 春节
  ["20270403", "20270405"], // 清明
  ["20270501", "20270505"], // 劳动节
  ["20270609", "20270611"], // 端午
  ["20270915", "20270917"], // 中秋
  ["20271001", "20271007"], // 国庆

  // 2028
  ["20280101", "20280103"], // 元旦
  ["20280125", "20280202"], // 春节
  ["20280402", "20280404"], // 清明
  ["20280429", "20280503"], // 劳动节
  ["20280527", "20280529"], // 端午
  ["20281001", "20281008"], // 国庆 & 中秋
];

const CN_MARKET_HOLIDAY_SET: Set<string> = new Set(
  CN_MARKET_HOLIDAY_RANGES.flatMap(([s, e]) => expandDateRange(s, e))
);

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function isCnMarketHoliday(date: Date): boolean {
  return CN_MARKET_HOLIDAY_SET.has(formatDateCompact(date));
}

export function isCnTradingDay(date: Date): boolean {
  return !isWeekend(date) && !isCnMarketHoliday(date);
}

/**
 * Following Business Day Convention (顺延至下一个非周末、非节假日交易日).
 */
export function adjustToNextTradingDay(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let guard = 0;
  while (!isCnTradingDay(d) && guard < 30) {
    d.setDate(d.getDate() + 1);
    guard++;
  }
  return d;
}

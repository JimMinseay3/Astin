import { reactive } from "vue";
import { apiFetchMarketMeta, type MarketMetaItem } from "./apiBridge";
import type { EtfLimitTier } from "./securityCode";

const STORAGE_KEY = "astin_market_limit_cache_v1";

interface PersistedCache {
  date: string;
  items: Record<string, MarketMetaItem>;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeCode(code: string): string {
  return (code || "").trim().toUpperCase().split(".")[0];
}

function loadTodayCache(): Record<string, MarketMetaItem> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedCache;
    if (parsed && parsed.date === getTodayKey() && parsed.items && typeof parsed.items === "object") {
      return parsed.items;
    }
  } catch {
    // Ignore corrupted storage
  }
  return {};
}

// Reactive map so Vue templates & quote sheets auto-update as soon as daily cache populates
export const dailyMarketMetaMap = reactive<Record<string, MarketMetaItem>>(loadTodayCache());
let cacheDate = getTodayKey();
const inFlightCodes = new Set<string>();

function persistCache() {
  try {
    const payload: PersistedCache = {
      date: cacheDate,
      items: { ...dailyMarketMetaMap },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function ensureSameDay() {
  const today = getTodayKey();
  if (cacheDate !== today) {
    for (const k of Object.keys(dailyMarketMetaMap)) {
      delete dailyMarketMetaMap[k];
    }
    cacheDate = today;
    persistCache();
  }
}

/**
 * 读取指定标的当日已缓存的官方涨跌幅档位（10 或 20）；未缓存返回 null。
 */
export function getCachedEtfLimitTier(code: string): EtfLimitTier | null {
  ensureSameDay();
  const raw = normalizeCode(code);
  const entry = dailyMarketMetaMap[raw];
  if (!entry || !entry.limitTier) return null;
  return entry.limitTier >= 20 ? 20 : 10;
}

/**
 * 读取指定标的当日缓存的完整行情元信息（昨收价、现价、涨跌停价、涨跌幅档位）。
 */
export function getCachedMarketMeta(code: string): MarketMetaItem | null {
  ensureSameDay();
  const raw = normalizeCode(code);
  return dailyMarketMetaMap[raw] || null;
}

/**
 * 批量查询并按日缓存缺失标的的公开行情涨跌幅档位（同标的每日仅查询一次）。
 */
export async function ensureDailyMarketLimits(codes: string[]): Promise<void> {
  ensureSameDay();
  const missing: string[] = [];
  for (const c of codes) {
    const raw = normalizeCode(c);
    if (!raw) continue;
    if (dailyMarketMetaMap[raw] || inFlightCodes.has(raw)) continue;
    missing.push(raw);
  }
  if (missing.length === 0) return;

  const uniqueMissing = Array.from(new Set(missing));
  uniqueMissing.forEach((c) => inFlightCodes.add(c));

  try {
    const res = await apiFetchMarketMeta(uniqueMissing);
    if (res?.success && res.data) {
      let updated = false;
      for (const [code, meta] of Object.entries(res.data)) {
        if (code && meta) {
          dailyMarketMetaMap[code] = meta;
          updated = true;
        }
      }
      if (updated) {
        persistCache();
      }
    }
  } catch (err) {
    console.warn("Market limit daily sync skipped:", err);
  } finally {
    uniqueMissing.forEach((c) => inFlightCodes.delete(c));
  }
}

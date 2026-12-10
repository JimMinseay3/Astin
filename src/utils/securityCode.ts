import { getCachedEtfLimitTier } from "./marketLimitCache";

export type ExchangeCode = "SH" | "SZ" | "BJ" | "HK" | "";
export type SecurityCategory = "ETF" | "STOCK" | "UNKNOWN";
export type EtfLimitTier = 10 | 20;

export interface SecurityMarketInfo {
  rawCode: string;
  exchange: ExchangeCode;
  suffix: string;
  fullCode: string;
  category: SecurityCategory;
  isEtf: boolean;
  etfLimitTier: EtfLimitTier | null;
  marketLabel: string; // e.g. '沪基' | '深基' | '沪市主板' | '科创板' | '深市主板' | '创业板' | '北交所'
  knockoutRule: string;
  invalidationThresholdPct: 5 | 8;
}

export type QuoteValidityStatus = "unknown" | "valid" | "invalid";

export interface QuoteValidityInfo {
  thresholdPct: 5 | 8;
  refPrice: number | null;
  currentPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  rangeText: string;
  changePct: number | null;
  status: QuoteValidityStatus;
  decimals: number;
}

const SH_ETF_PREFIXES = ["50", "51", "52", "56", "58"];
const SZ_ETF_PREFIXES = ["15", "16", "18"];
const SH_STOCK_PREFIXES = ["60", "68"];
const SZ_STOCK_PREFIXES = ["00", "30"];
const BJ_STOCK_PREFIXES = ["43", "83", "87", "92"];

// 已知深市/跨市场 20cm（±20% 涨跌幅）创业板及双创 ETF 代码集合
const KNOWN_20CM_ETF_CODES = new Set([
  // 创业板核心宽基 & 策略 ETF
  "159915", // 创业板ETF(易方达)
  "159949", // 创业板50ETF(华安)
  "159952", // 创业板ETF广发
  "159977", // 创业板ETF天弘
  "159967", // 创业板成长ETF
  "159966", // 创蓝筹ETF
  "159957", // 创业板ETF华夏
  "159908", // 创业板ETF博时
  "159971", // 创业板ETF富国
  "159975", // 深证100/创成长系
  "159681", // 创50ETF
  "159682", // 创业板增强ETF
  "159775", // 创业板科技ETF
  "159819", // 人工智能/创业系
  "159557", // 创业板中盘200ETF
  "159571", // 创业板200ETF
  "159575", // 创业板200ETF
  // 科创创业 50（双创50）ETF
  "159780",
  "159781",
  "159782",
  "159783",
  "588300",
  "588310",
  "588320",
  "588330",
  "588350",
  "588360",
  "588380",
  "588390",
  "588400",
]);

const ETF_20CM_NAME_KEYWORDS = [
  "科创",
  "科創",
  "创业",
  "創業",
  "双创",
  "雙創",
  "创50",
  "創50",
  "创成长",
  "創成長",
  "创蓝筹",
  "創藍籌",
  "创科技",
  "创医药",
  "创大盘",
  "创中盘",
  "创200",
  "创精选",
];

function normalizeRawCode(code: string): string {
  if (!code) return "";
  return String(code).trim().toUpperCase().split(".")[0];
}

export function isHkStockCode(code: string): boolean {
  const trimmed = String(code || "").trim().toUpperCase();
  const raw = normalizeRawCode(trimmed);
  if (trimmed.endsWith(".HK")) return true;
  // 港股主板/创业板代码均为 5 位纯数字（如 00285、00700、01810、09988）
  return /^\d{5}$/.test(raw);
}

export function isShIndexCode(code: string): boolean {
  const raw = normalizeRawCode(code);
  // 上证/中证指数代码常以 000xxxIDX 形式出现（如 000016IDX 上证50、000300IDX 沪深300、000905IDX 中证500、000852IDX 中证1000）
  return raw.endsWith("IDX") && raw.startsWith("000");
}

export function isSzIndexCode(code: string): boolean {
  const raw = normalizeRawCode(code);
  return raw.startsWith("399");
}

export function isShEtfCode(code: string): boolean {
  const raw = normalizeRawCode(code);
  if (isHkStockCode(code)) return false;
  return /^\d{6}$/.test(raw) && SH_ETF_PREFIXES.some((p) => raw.startsWith(p));
}

export function isSzEtfCode(code: string): boolean {
  const raw = normalizeRawCode(code);
  if (isHkStockCode(code)) return false;
  return /^\d{6}$/.test(raw) && SZ_ETF_PREFIXES.some((p) => raw.startsWith(p));
}

export function isEtfCode(code: string): boolean {
  return isShEtfCode(code) || isSzEtfCode(code);
}

/**
 * 识别 ETF 涨跌幅档位（10cm / 20cm）；非 ETF 返回 null。
 * 优先级：当日公开行情权威缓存 -> 上交所科创板 ETF(58xxxx) -> 已知 20cm 代码表 -> 名称关键词 -> 默认 10cm。
 */
export function detectEtfLimitTier(code: string, name?: string): EtfLimitTier | null {
  if (!isEtfCode(code)) return null;
  const raw = normalizeRawCode(code);

  // 0. 优先使用当日公开行情计算并缓存的权威涨跌幅档位（100% 精确）
  const cachedTier = getCachedEtfLimitTier(raw);
  if (cachedTier !== null) return cachedTier;

  // 1. 上交所 58xxxx 全部为科创板/双创 20cm ETF
  if (raw.startsWith("58")) return 20;

  // 2. 已知深市创业板/双创 20cm ETF 代码表
  if (KNOWN_20CM_ETF_CODES.has(raw)) return 20;

  // 3. 根据标的名称关键词识别（覆盖新发科创/创业/双创 ETF）
  if (name) {
    const cleanName = String(name).trim();
    if (ETF_20CM_NAME_KEYWORDS.some((kw) => cleanName.includes(kw))) {
      return 20;
    }
  }

  // 4. 其余沪基/深基默认 10cm
  return 10;
}

export function getExchangeCode(code: string): ExchangeCode {
  if (!code) return "";
  const trimmed = String(code).trim().toUpperCase();
  const raw = normalizeRawCode(trimmed);

  // 优先识别 5 位港股代码（如 00285 / 01810），避免 00 开头被误判为 .SZ
  if (isHkStockCode(trimmed)) return "HK";

  // 优先纠正 000xxxIDX（上证50/沪深300/中证500/中证1000等）强制归属 SH，即使上游错带 .SZ
  if (isShIndexCode(raw)) return "SH";
  if (isSzIndexCode(raw)) return "SZ";

  if (trimmed.endsWith(".SH")) return "SH";
  if (trimmed.endsWith(".SZ")) return "SZ";
  if (trimmed.endsWith(".BJ")) return "BJ";

  if (SH_STOCK_PREFIXES.some((p) => raw.startsWith(p)) || isShEtfCode(raw)) {
    return "SH";
  }
  if (SZ_STOCK_PREFIXES.some((p) => raw.startsWith(p)) || isSzEtfCode(raw)) {
    return "SZ";
  }
  if (BJ_STOCK_PREFIXES.some((p) => raw.startsWith(p))) {
    return "BJ";
  }
  return "";
}

export function getExchangeSuffix(code: string): string {
  const ex = getExchangeCode(code);
  return ex ? `.${ex}` : "";
}

export function formatFullSecurityCode(code: string): string {
  if (!code) return "";
  const trimmed = String(code).trim().toUpperCase();
  const raw = normalizeRawCode(trimmed);
  if (isHkStockCode(trimmed)) return `${raw}.HK`;
  if (isShIndexCode(raw)) return `${raw}.SH`;
  if (isSzIndexCode(raw)) return `${raw}.SZ`;
  if (/\.(SH|SZ|BJ|HK)$/.test(trimmed)) return trimmed;
  const suffix = getExchangeSuffix(trimmed);
  return suffix ? `${trimmed}${suffix}` : trimmed;
}

/**
 * 获取敲出规则文案：
 * - ETF（20cm）及个股（创业板30/科创板68）: 連2板敲出
 * - ETF（10cm）及个股（沪深主板60/00等）: 連3板敲出
 */
export function getKnockoutRule(
  code: string,
  name?: string,
  etfLimitOverride?: EtfLimitTier | null
): string {
  const raw = normalizeRawCode(code);

  if (isEtfCode(raw)) {
    const tier = etfLimitOverride ?? detectEtfLimitTier(raw, name) ?? 10;
    return tier === 20 ? "連2板敲出" : "連3板敲出";
  }

  if (raw.startsWith("30") || raw.startsWith("68")) {
    return "連2板敲出";
  }
  return "連3板敲出";
}

/**
 * 获取报价失效波动阈值：
 * - 双创个股（创业板30 / 科创板68）及 20cm ETF -> 8%
 * - 主板个股（60 / 00等）及 10cm ETF -> 5%
 */
export function getInvalidationThresholdPct(
  code: string,
  name?: string,
  etfLimitOverride?: EtfLimitTier | null
): 5 | 8 {
  const raw = normalizeRawCode(code);
  if (isEtfCode(raw)) {
    const tier = etfLimitOverride ?? detectEtfLimitTier(raw, name) ?? 10;
    return tier === 20 ? 8 : 5;
  }
  if (raw.startsWith("30") || raw.startsWith("68")) {
    return 8;
  }
  return 5;
}

/**
 * 计算报价有效价格区间及当前报价失效状态
 */
export function calcQuoteValidity(params: {
  code: string;
  name?: string;
  etfLimitOverride?: EtfLimitTier | null;
  refPrice?: number | null;
  currentPrice?: number | null;
}): QuoteValidityInfo {
  const thresholdPct = getInvalidationThresholdPct(
    params.code,
    params.name,
    params.etfLimitOverride
  );
  const decimals = isEtfCode(params.code) ? 3 : 2;
  const refPrice =
    typeof params.refPrice === "number" && Number.isFinite(params.refPrice) && params.refPrice > 0
      ? params.refPrice
      : null;
  const currentPrice =
    typeof params.currentPrice === "number" &&
    Number.isFinite(params.currentPrice) &&
    params.currentPrice > 0
      ? params.currentPrice
      : null;

  if (refPrice === null) {
    return {
      thresholdPct,
      refPrice: null,
      currentPrice,
      minPrice: null,
      maxPrice: null,
      rangeText: "",
      changePct: null,
      status: "unknown",
      decimals,
    };
  }

  const ratio = thresholdPct / 100;
  const minPrice = Number((refPrice * (1 - ratio)).toFixed(decimals));
  const maxPrice = Number((refPrice * (1 + ratio)).toFixed(decimals));
  const rangeText = `${minPrice.toFixed(decimals)} ~ ${maxPrice.toFixed(decimals)}`;

  if (currentPrice === null) {
    return {
      thresholdPct,
      refPrice,
      currentPrice: null,
      minPrice,
      maxPrice,
      rangeText,
      changePct: null,
      status: "valid",
      decimals,
    };
  }

  const changePct = ((currentPrice - refPrice) / refPrice) * 100;
  const absChange = Math.abs(changePct);

  let status: QuoteValidityStatus = "valid";
  if (absChange >= thresholdPct) {
    status = "invalid";
  }

  return {
    thresholdPct,
    refPrice,
    currentPrice,
    minPrice,
    maxPrice,
    rangeText,
    changePct,
    status,
    decimals,
  };
}

export function getSecurityMarketInfo(
  code: string,
  name?: string,
  etfLimitOverride?: EtfLimitTier | null
): SecurityMarketInfo {
  const rawCode = normalizeRawCode(code);
  const exchange = getExchangeCode(code);
  const suffix = exchange ? `.${exchange}` : "";
  const fullCode = formatFullSecurityCode(code);

  let category: SecurityCategory = "UNKNOWN";
  let marketLabel = "";
  let etfLimitTier: EtfLimitTier | null = null;

  if (isHkStockCode(code)) {
    category = "STOCK";
    marketLabel = "港股";
  } else if (isShEtfCode(rawCode)) {
    category = "ETF";
    marketLabel = "沪基";
    etfLimitTier = etfLimitOverride ?? detectEtfLimitTier(rawCode, name) ?? 10;
  } else if (isSzEtfCode(rawCode)) {
    category = "ETF";
    marketLabel = "深基";
    etfLimitTier = etfLimitOverride ?? detectEtfLimitTier(rawCode, name) ?? 10;
  } else if (rawCode.startsWith("68")) {
    category = "STOCK";
    marketLabel = "科创板";
  } else if (rawCode.startsWith("60")) {
    category = "STOCK";
    marketLabel = "沪市主板";
  } else if (rawCode.startsWith("30")) {
    category = "STOCK";
    marketLabel = "创业板";
  } else if (rawCode.startsWith("00")) {
    category = "STOCK";
    marketLabel = "深市主板";
  } else if (BJ_STOCK_PREFIXES.some((p) => rawCode.startsWith(p))) {
    category = "STOCK";
    marketLabel = "北交所";
  }

  return {
    rawCode,
    exchange,
    suffix,
    fullCode,
    category,
    isEtf: category === "ETF",
    etfLimitTier,
    marketLabel,
    knockoutRule: getKnockoutRule(rawCode, name, etfLimitOverride),
    invalidationThresholdPct: getInvalidationThresholdPct(rawCode, name, etfLimitOverride),
  };
}

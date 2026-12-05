import {
  formatTenor,
  getBestQuoteItem,
} from "./quoteSheetCanvas";
import { formatFullSecurityCode } from "./securityCode";

export type TradeOrderDirection = "open" | "close";

export interface TradeOrderForm {
  direction: TradeOrderDirection;
  securityName: string;
  securityCode: string;
  tenor: string;
  optionType: string;
  feeRate: string;
  notionalScale: string;
  startDate: string;
  expiryDate: string;
  fastestExercise: string;
  initialPrice: string;
  orderInstruction: string;
}

export function formatCompactDate(dateStr?: string): string {
  if (!dateStr) return "";
  const datePart = String(dateStr).trim().split(" ")[0];
  const digits = datePart.replace(/[^0-9]/g, "");
  if (digits.length === 8) return digits;
  const parts = datePart.split(/[-/]/);
  if (parts.length === 3) {
    return `${parts[0]}${parts[1].padStart(2, "0")}${parts[2].padStart(2, "0")}`;
  }
  return "";
}

export function getTodayCompactDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function formatOptionTypeNoSpace(structureName?: string): string {
  if (!structureName) return "";
  const num = structureName.replace(/[^0-9.]/g, "");
  if (num) return `${num}%call`;
  return structureName;
}

export function formatNotionalWan(notionalValue?: number | string): string {
  const num = Number(notionalValue);
  if (!Number.isFinite(num) || num <= 0) return "";
  const wan = num / 10000;
  const formatted = Number.isInteger(wan) ? String(wan) : wan.toFixed(2).replace(/\.?0+$/, "");
  return `${formatted}万`;
}

export function formatSpacedTValue(tValue: string): string {
  if (tValue === "T+1" || tValue === "T + 1") return "T + 1";
  if (tValue === "T+5" || tValue === "T + 5") return "T + 5";
  return tValue || "T + 5";
}

function inferFastestExercise(
  createTime: string | undefined,
  earliestExerciseDate: string | undefined,
  tOneEnabled: boolean
): string {
  if (tOneEnabled) return "T + 1";
  if (!createTime || !earliestExerciseDate) return "T + 5";
  try {
    const cDate = new Date(createTime.split(" ")[0]);
    const eDate = new Date(earliestExerciseDate.split(" ")[0]);
    cDate.setHours(0, 0, 0, 0);
    eDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((eDate.getTime() - cDate.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays <= 3 ? "T + 1" : "T + 5";
  } catch {
    return "T + 5";
  }
}

export function createEmptyTradeOrderForm(
  direction: TradeOrderDirection = "open"
): TradeOrderForm {
  return {
    direction,
    securityName: "",
    securityCode: "",
    tenor: "",
    optionType: "100%call",
    feeRate: "",
    notionalScale: "",
    startDate: getTodayCompactDate(),
    expiryDate: "",
    fastestExercise: "T + 5",
    initialPrice: "",
    orderInstruction: "市价",
  };
}

export function buildTradeOrderFormFromInquiry(params: {
  record: any;
  inquiry?: any;
  direction: TradeOrderDirection;
  markup: number;
  tOneEnabled: boolean;
}): TradeOrderForm {
  const { record, direction, markup, tOneEnabled } = params;
  const inquiryItems = Array.isArray(record?.inquiryItems) ? record.inquiryItems : [];
  const targetInquiry =
    params.inquiry ||
    inquiryItems.find((i: any) => getBestQuoteItem(i.quoteItems)) ||
    inquiryItems[0] ||
    null;

  const bestQuote = targetInquiry ? getBestQuoteItem(targetInquiry.quoteItems) : null;
  const rawCode = record?.securityCode || "";
  const fullCode = formatFullSecurityCode(rawCode);

  const feeRate =
    bestQuote && typeof bestQuote.price === "number"
      ? `${(bestQuote.price + (Number.isFinite(markup) ? markup : 0)).toFixed(2)}%`
      : "";

  const startDate = formatCompactDate(record?.createTime) || getTodayCompactDate();
  const expiryDate = formatCompactDate(bestQuote?.refExpDate);
  const fastestExercise = inferFastestExercise(
    record?.createTime,
    bestQuote?.earliestExerciseDate,
    tOneEnabled
  );

  return {
    direction,
    securityName: record?.securityName || "",
    securityCode: fullCode,
    tenor: targetInquiry ? formatTenor(targetInquiry.dateLimit || "") : "",
    optionType: targetInquiry
      ? formatOptionTypeNoSpace(targetInquiry.structureName)
      : "100%call",
    feeRate,
    notionalScale: formatNotionalWan(record?.notionalValue),
    startDate,
    expiryDate,
    fastestExercise,
    initialPrice: "",
    orderInstruction: "市价",
  };
}

export function formatTradeOrderText(form: TradeOrderForm): string {
  const ensurePercent = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return "";
    return trimmed.endsWith("%") ? trimmed : `${trimmed}%`;
  };

  if (form.direction === "open") {
    return [
      "开仓指令",
      `标的名称: ${form.securityName.trim()}`,
      `标的代码: ${form.securityCode.trim()}`,
      `期限: ${form.tenor.trim()}`,
      `期权类型: ${form.optionType.trim()}`,
      "交易方向: 开仓",
      `期权费率: ${ensurePercent(form.feeRate)}`,
      `名义本金规模: ${form.notionalScale.trim()}`,
      `起始日: ${form.startDate.trim()}`,
      `到期日: ${form.expiryDate.trim()}`,
      `最快行权日: ${form.fastestExercise.trim()}`,
      `开仓指令: ${form.orderInstruction.trim()}`,
      "请确认",
    ].join("\n");
  }

  return [
    "平仓指令",
    `标的名称: ${form.securityName.trim()}`,
    `标的代码: ${form.securityCode.trim()}`,
    `期限: ${form.tenor.trim()}`,
    `期权类型: ${form.optionType.trim()}`,
    "交易方向: 平仓",
    `期权费率: ${ensurePercent(form.feeRate)}`,
    `名义本金规模: ${form.notionalScale.trim()}`,
    `起始日: ${form.startDate.trim()}`,
    `期初价: ${form.initialPrice.trim()}`,
    `平仓指令: ${form.orderInstruction.trim()}`,
    "请确认",
  ].join("\n");
}

export function getMissingTradeOrderFields(form: TradeOrderForm): string[] {
  const missing: string[] = [];
  if (!form.securityName.trim()) missing.push("标的名称");
  if (!form.securityCode.trim()) missing.push("标的代码");
  if (!form.tenor.trim()) missing.push("期限");
  if (!form.optionType.trim()) missing.push("期权类型");
  if (!form.feeRate.trim()) missing.push("期权费率");
  if (!form.notionalScale.trim()) missing.push("名义本金规模");
  if (!form.startDate.trim()) missing.push("起始日");

  if (form.direction === "open") {
    if (!form.expiryDate.trim()) missing.push("到期日");
    if (!form.fastestExercise.trim()) missing.push("最快行权日");
  } else {
    if (!form.initialPrice.trim()) missing.push("期初价");
  }

  if (!form.orderInstruction.trim()) {
    missing.push(form.direction === "open" ? "开仓指令" : "平仓指令");
  }
  return missing;
}

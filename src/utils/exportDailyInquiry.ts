import * as XLSX from "xlsx";
import {
  formatStructureCall,
  formatTenor,
  getBestQuoteItem,
} from "./quoteSheetCanvas";
import {
  calcQuoteValidity,
  formatFullSecurityCode,
  getKnockoutRule,
  type EtfLimitTier,
} from "./securityCode";

export interface DailyExportOptions {
  getRowId: (item: any, index: number) => string;
  getMarkup: (rowId: string) => number;
  getTOneEnabled: (rowId: string) => boolean;
  getEtfLimitOverride?: (rowId: string) => EtfLimitTier | null;
  getPriceInfo?: (item: any, rowId: string) => { refPrice: number | null; currentPrice: number | null };
  includeMarkup: boolean;
}

export interface DailyDetailRow {
  询价时间: string;
  标的代码: string;
  标的名称: string;
  "名义本金(元)": number;
  结构代码: string;
  结构说明: string;
  期限: string;
  "原始最优报价(%)": string;
  "加价(%)": string;
  "对外报价(%)": string;
  "预估期权费(元)": string;
  成交商: string;
  业务类型: string;
  最快行权: string;
  参考到期日: string;
  敲出规则: string;
  "失效阈值(%)": string;
  有效价格范围: string;
  报价状态: string;
}

export interface DailySummaryRow {
  日期: string;
  标的代码: string;
  标的名称: string;
  询价笔数: number;
  有效报价项数: number;
  "名义本金合计(元)": number;
  报价概览: string;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function extractRecordDate(createTime?: string): string {
  if (!createTime) return "";
  const datePart = String(createTime).trim().split(" ")[0];
  if (!datePart) return "";
  const normalized = datePart.replace(/\//g, "-");
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return "";
  return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
}

export function getAvailableDates(records: any[]): { date: string; count: number }[] {
  const map = new Map<string, number>();
  for (const item of records) {
    const d = extractRecordDate(item.createTime);
    if (!d) continue;
    map.set(d, (map.get(d) || 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, count]) => ({ date, count }));
}

export function filterRecordsByDate(records: any[], dateKey: string): any[] {
  if (!dateKey || dateKey === "ALL") return records;
  return records.filter((item) => extractRecordDate(item.createTime) === dateKey);
}

function inferExerciseTValue(
  createTime: string | undefined,
  earliestExerciseDate: string | undefined,
  manualTOne: boolean
): string {
  if (manualTOne) return "T+1";
  if (!createTime || !earliestExerciseDate) return "T+5";
  try {
    const cDate = new Date(createTime.split(" ")[0]);
    const eDate = new Date(earliestExerciseDate.split(" ")[0]);
    cDate.setHours(0, 0, 0, 0);
    eDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((eDate.getTime() - cDate.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays <= 3 ? "T+1" : "T+5";
  } catch {
    return "T+5";
  }
}

export function buildDailyExportDataset(
  allRecords: any[],
  dateKey: string,
  options: DailyExportOptions
): {
  matchedRecords: any[];
  detailRows: DailyDetailRow[];
  summaryRows: DailySummaryRow[];
} {
  const matchedRecords: { item: any; origIndex: number }[] = [];
  allRecords.forEach((item, idx) => {
    if (!dateKey || dateKey === "ALL" || extractRecordDate(item.createTime) === dateKey) {
      matchedRecords.push({ item, origIndex: idx });
    }
  });

  const detailRows: DailyDetailRow[] = [];
  const summaryMap = new Map<
    string,
    {
      date: string;
      fullCode: string;
      securityName: string;
      inquiryCount: number;
      validQuoteCount: number;
      totalNotional: number;
      quoteSnippets: string[];
    }
  >();

  for (const { item, origIndex } of matchedRecords) {
    const rowId = options.getRowId(item, origIndex);
    const markup = options.includeMarkup ? options.getMarkup(rowId) : 0;
    const manualTOne = options.getTOneEnabled(rowId);

    const code = item.securityCode || "";
    const fullCode = formatFullSecurityCode(code);
    const securityName = item.securityName || "";
    const notional = Number(item.notionalValue) || 0;
    const recordDate = extractRecordDate(item.createTime) || "-";
    const etfOverride = options.getEtfLimitOverride ? options.getEtfLimitOverride(rowId) : null;
    const knockoutRule = getKnockoutRule(code, securityName, etfOverride);
    const priceInfo = options.getPriceInfo
      ? options.getPriceInfo(item, rowId)
      : { refPrice: null, currentPrice: null };
    const validity = calcQuoteValidity({
      code,
      name: securityName,
      etfLimitOverride: etfOverride,
      refPrice: priceInfo.refPrice,
      currentPrice: priceInfo.currentPrice,
    });
    const validityStatusText =
      validity.status === "invalid"
        ? "已失效"
        : validity.status === "valid"
          ? "有效"
          : "-";

    const summaryKey = `${recordDate}_${fullCode}`;
    if (!summaryMap.has(summaryKey)) {
      summaryMap.set(summaryKey, {
        date: recordDate,
        fullCode,
        securityName,
        inquiryCount: 0,
        validQuoteCount: 0,
        totalNotional: 0,
        quoteSnippets: [],
      });
    }
    const summary = summaryMap.get(summaryKey)!;
    summary.inquiryCount += 1;
    summary.totalNotional += notional;

    const inquiryItems = Array.isArray(item.inquiryItems) ? item.inquiryItems : [];

    if (inquiryItems.length === 0) {
      detailRows.push({
        询价时间: item.createTime || "",
        标的代码: fullCode,
        标的名称: securityName,
        "名义本金(元)": notional,
        结构代码: "-",
        结构说明: "-",
        期限: "-",
        "原始最优报价(%)": "待报价",
        "加价(%)": markup.toFixed(2),
        "对外报价(%)": "待报价",
        "预估期权费(元)": "-",
        成交商: "-",
        业务类型: "-",
        最快行权: manualTOne ? "T+1" : "T+5",
        参考到期日: "-",
        敲出规则: knockoutRule,
        "失效阈值(%)": `±${validity.thresholdPct}%`,
        有效价格范围: validity.rangeText || "-",
        报价状态: validityStatusText,
      });
      continue;
    }

    for (const inquiry of inquiryItems) {
      const best = getBestQuoteItem(inquiry.quoteItems);
      const tenor = formatTenor(inquiry.dateLimit || "");
      const structureCall = formatStructureCall(inquiry.structureName || "");

      if (best && typeof best.price === "number") {
        const finalPrice = best.price + markup;
        const estFee = (notional * finalPrice) / 100;
        const tVal = inferExerciseTValue(
          item.createTime,
          best.earliestExerciseDate,
          manualTOne
        );

        summary.validQuoteCount += 1;
        summary.quoteSnippets.push(
          `${inquiry.structureName}/${tenor}:${finalPrice.toFixed(2)}%`
        );

        detailRows.push({
          询价时间: item.createTime || "",
          标的代码: fullCode,
          标的名称: securityName,
          "名义本金(元)": notional,
          结构代码: inquiry.structureName || "",
          结构说明: structureCall,
          期限: tenor,
          "原始最优报价(%)": best.price.toFixed(2),
          "加价(%)": markup.toFixed(2),
          "对外报价(%)": finalPrice.toFixed(2),
          "预估期权费(元)": estFee.toFixed(2),
          成交商: best.sellerFundid ? `交易员 #${best.sellerFundid}` : "-",
          业务类型: best.busType || "-",
          最快行权: tVal,
          参考到期日: best.refExpDate || "-",
          敲出规则: knockoutRule,
          "失效阈值(%)": `±${validity.thresholdPct}%`,
          有效价格范围: validity.rangeText || "-",
          报价状态: validityStatusText,
        });
      } else {
        detailRows.push({
          询价时间: item.createTime || "",
          标的代码: fullCode,
          标的名称: securityName,
          "名义本金(元)": notional,
          结构代码: inquiry.structureName || "",
          结构说明: structureCall,
          期限: tenor,
          "原始最优报价(%)": "待报价",
          "加价(%)": markup.toFixed(2),
          "对外报价(%)": "待报价",
          "预估期权费(元)": "-",
          成交商: "-",
          业务类型: "-",
          最快行权: manualTOne ? "T+1" : "T+5",
          参考到期日: "-",
          敲出规则: knockoutRule,
          "失效阈值(%)": `±${validity.thresholdPct}%`,
          有效价格范围: validity.rangeText || "-",
          报价状态: validityStatusText,
        });
      }
    }
  }

  const summaryRows: DailySummaryRow[] = Array.from(summaryMap.values()).map((s) => ({
    日期: s.date,
    标的代码: s.fullCode,
    标的名称: s.securityName,
    询价笔数: s.inquiryCount,
    有效报价项数: s.validQuoteCount,
    "名义本金合计(元)": s.totalNotional,
    报价概览: s.quoteSnippets.join(" | ") || "暂无报价",
  }));

  return {
    matchedRecords: matchedRecords.map((m) => m.item),
    detailRows,
    summaryRows,
  };
}

export function exportDailyInquiryExcel(
  allRecords: any[],
  dateKey: string,
  options: DailyExportOptions
): { recordCount: number; rowCount: number; fileName: string } {
  const { matchedRecords, detailRows, summaryRows } = buildDailyExportDataset(
    allRecords,
    dateKey,
    options
  );

  if (detailRows.length === 0) {
    throw new Error("所选日期没有可导出的询价记录");
  }

  const wb = XLSX.utils.book_new();

  const detailSheet = XLSX.utils.json_to_sheet(detailRows);
  detailSheet["!cols"] = [
    { wch: 20 }, // 询价时间
    { wch: 13 }, // 标的代码
    { wch: 14 }, // 标的名称
    { wch: 15 }, // 名义本金
    { wch: 10 }, // 结构代码
    { wch: 12 }, // 结构说明
    { wch: 8 },  // 期限
    { wch: 16 }, // 原始最优报价
    { wch: 10 }, // 加价
    { wch: 14 }, // 对外报价
    { wch: 16 }, // 预估期权费
    { wch: 14 }, // 成交商
    { wch: 10 }, // 业务类型
    { wch: 10 }, // 最快行权
    { wch: 14 }, // 参考到期日
    { wch: 14 }, // 敲出规则
    { wch: 12 }, // 失效阈值
    { wch: 18 }, // 有效价格范围
    { wch: 10 }, // 报价状态
  ];
  XLSX.utils.book_append_sheet(wb, detailSheet, "每日询价明细");

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 18 },
    { wch: 52 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, "标的汇总");

  const label = dateKey === "ALL" ? `全部_${getTodayDateStr()}` : dateKey;
  const fileName = `Astin_每日询价记录_${label}.xlsx`;
  XLSX.writeFile(wb, fileName);

  return {
    recordCount: matchedRecords.length,
    rowCount: detailRows.length,
    fileName,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportDailyInquiryCsv(
  allRecords: any[],
  dateKey: string,
  options: DailyExportOptions
): { recordCount: number; rowCount: number; fileName: string } {
  const { matchedRecords, detailRows } = buildDailyExportDataset(
    allRecords,
    dateKey,
    options
  );

  if (detailRows.length === 0) {
    throw new Error("所选日期没有可导出的询价记录");
  }

  const headers = Object.keys(detailRows[0]) as (keyof DailyDetailRow)[];
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...detailRows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(",")),
  ];

  // UTF-8 BOM ensures Excel on Windows displays Chinese characters cleanly
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const label = dateKey === "ALL" ? `全部_${getTodayDateStr()}` : dateKey;
  const fileName = `Astin_每日询价记录_${label}.csv`;

  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    recordCount: matchedRecords.length,
    rowCount: detailRows.length,
    fileName,
  };
}

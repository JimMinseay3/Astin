import {
  calcQuoteValidity,
  formatFullSecurityCode,
  getExchangeSuffix as resolveExchangeSuffix,
  getKnockoutRule,
  type EtfLimitTier,
  type QuoteValidityInfo,
} from "./securityCode";

export interface QuoteSheetCard {
  tenor: string;
  rateText: string;
  structureText: string;
  exerciseText: string;
}

export interface QuoteSheetData {
  securityName: string;
  fullCode: string;
  quoteDate: string;
  cards: QuoteSheetCard[];
  notes: string[];
  validity: QuoteValidityInfo;
}

export interface BuildQuoteSheetOptions {
  markup: number;
  tOneEnabled: boolean;
  dividendAdjust?: boolean;
  etfLimitOverride?: EtfLimitTier | null;
  refPrice?: number | null;
  currentPrice?: number | null;
}

export function getExchangeSuffix(code: string): string {
  return resolveExchangeSuffix(code);
}

export function formatTenor(dateLimit: string): string {
  if (!dateLimit) return "";
  if (dateLimit.startsWith("M") || dateLimit.startsWith("W") || dateLimit.startsWith("D")) {
    return dateLimit.substring(1) + dateLimit.charAt(0);
  }
  return dateLimit;
}

export function formatStructureCall(structureName: string): string {
  if (!structureName) return "";
  const num = structureName.replace(/[^0-9.]/g, "");
  if (num) {
    return `${num}% call`;
  }
  return structureName;
}

export function formatQuoteDate(createTime?: string): string {
  if (createTime) {
    const datePart = createTime.trim().split(" ")[0];
    if (datePart && /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(datePart)) {
      return datePart.replace(/-/g, "/");
    }
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

export function getBestQuoteItem(quoteItems: any[] | undefined): any | null {
  if (!quoteItems || quoteItems.length === 0) return null;
  let best = quoteItems[0];
  for (const q of quoteItems) {
    if (typeof q.price === "number" && q.price < best.price) {
      best = q;
    }
  }
  return best;
}

export function buildQuoteSheetData(item: any, options: BuildQuoteSheetOptions): QuoteSheetData {
  const code = item.securityCode || "";
  const fullCode = formatFullSecurityCode(code);
  const securityName = item.securityName || "";
  const quoteDate = formatQuoteDate(item.createTime);
  const tValue = options.tOneEnabled ? "T+1" : "T+5";

  const cards: QuoteSheetCard[] = [];
  const inquiryItems = Array.isArray(item.inquiryItems) ? item.inquiryItems : [];

  for (const inquiry of inquiryItems) {
    const bestQuote = getBestQuoteItem(inquiry.quoteItems);
    if (!bestQuote || typeof bestQuote.price !== "number") continue;

    const finalPrice = bestQuote.price + (Number.isFinite(options.markup) ? options.markup : 0);
    cards.push({
      tenor: formatTenor(inquiry.dateLimit),
      rateText: `${finalPrice.toFixed(2)}%`,
      structureText: formatStructureCall(inquiry.structureName),
      exerciseText: `最快行权：${tValue}`,
    });
  }

  const knockoutRule = getKnockoutRule(code, securityName, options.etfLimitOverride);
  const validity = calcQuoteValidity({
    code,
    name: securityName,
    etfLimitOverride: options.etfLimitOverride,
    refPrice: options.refPrice,
    currentPrice: options.currentPrice,
  });

  const invalidationNote = `· 盘中股价涨跌${validity.thresholdPct}%以上本报价无效`;

  const dividendNote = options.dividendAdjust
    ? "现金分红调整期初价"
    : "现金分红不调整期初价";

  return {
    securityName,
    fullCode,
    quoteDate,
    cards,
    notes: [
      `· ${knockoutRule}`,
      invalidationNote,
      `· ${dividendNote}`,
    ],
    validity,
  };
}

export function renderQuoteSheetToCanvas(data: QuoteSheetData, scale = 2): HTMLCanvasElement {
  const width = 600;
  const outerPadX = 0;
  const headerHeight = 52;
  const sectionGap = 18;
  const cols = 3;
  const gapX = 18;
  const gapY = 18;
  const cardWidth = (width - outerPadX * 2 - gapX * (cols - 1)) / cols;
  const cardHeaderHeight = 40;
  const cardBodyHeight = 148;
  const cardHeight = cardHeaderHeight + cardBodyHeight;

  const rowCount = Math.max(1, Math.ceil(data.cards.length / cols));
  const gridHeight =
    data.cards.length > 0
      ? rowCount * cardHeight + (rowCount - 1) * gapY
      : 100;

  const notesPaddingY = 18;
  const noteLineHeight = 30;
  const notesHeight = notesPaddingY * 2 + data.notes.length * noteLineHeight;

  const totalHeight = headerHeight + sectionGap + gridHeight + sectionGap + notesHeight;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(totalHeight * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法创建 Canvas 2D 上下文");
  }

  ctx.scale(scale, scale);

  const fontFamily =
    '"Microsoft YaHei", "PingFang SC", "Helvetica Neue", Arial, sans-serif';

  // Exact sampled palette from reference image
  const NAVY = "#203764";
  const ICE_BLUE = "#DDEBF7";
  const WHITE = "#FFFFFF";
  const TEXT_DARK = "#161616";
  const TEXT_SUB = "#333333";

  // White canvas background (gaps between blocks)
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, width, totalHeight);

  // Full-width Navy Header
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, width, headerHeight);

  ctx.fillStyle = WHITE;
  ctx.font = `700 22px ${fontFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${data.securityName}  ${data.fullCode}`, 14, headerHeight / 2);

  ctx.fillStyle = WHITE;
  ctx.font = `600 14px ${fontFamily}`;
  ctx.textAlign = "right";
  ctx.fillText(`报价时间：${data.quoteDate}`, width - 14, headerHeight / 2);

  // 3-Column Quote Grid
  const gridStartY = headerHeight + sectionGap;

  if (data.cards.length === 0) {
    ctx.fillStyle = ICE_BLUE;
    ctx.fillRect(0, gridStartY, width, gridHeight);
    ctx.fillStyle = TEXT_SUB;
    ctx.font = `600 14px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("暂无有效报价项", width / 2, gridStartY + gridHeight / 2);
  } else {
    data.cards.forEach((card, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = outerPadX + col * (cardWidth + gapX);
      const y = gridStartY + row * (cardHeight + gapY);
      const centerX = x + cardWidth / 2;

      // Card Header (Navy)
      ctx.fillStyle = NAVY;
      ctx.fillRect(x, y, cardWidth, cardHeaderHeight);

      ctx.fillStyle = WHITE;
      ctx.font = `700 19px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(card.tenor, centerX, y + cardHeaderHeight / 2);

      // Card Body (Ice Blue)
      const bodyY = y + cardHeaderHeight;
      ctx.fillStyle = ICE_BLUE;
      ctx.fillRect(x, bodyY, cardWidth, cardBodyHeight);

      // Rate (Large Bold Black)
      ctx.fillStyle = TEXT_DARK;
      ctx.font = `800 32px ${fontFamily}`;
      ctx.fillText(card.rateText, centerX, bodyY + 48);

      // Structure (e.g. 100% call)
      ctx.fillStyle = TEXT_SUB;
      ctx.font = `700 14px ${fontFamily}`;
      ctx.fillText(card.structureText, centerX, bodyY + 98);

      // Fastest exercise
      ctx.fillStyle = TEXT_SUB;
      ctx.font = `600 13.5px ${fontFamily}`;
      ctx.fillText(card.exerciseText, centerX, bodyY + 124);
    });
  }

  // Footer Notes Block (Full-width Ice Blue)
  const notesY = gridStartY + gridHeight + sectionGap;
  ctx.fillStyle = ICE_BLUE;
  ctx.fillRect(0, notesY, width, notesHeight);

  ctx.fillStyle = TEXT_DARK;
  ctx.font = `700 13px ${fontFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  data.notes.forEach((note, idx) => {
    const lineY = notesY + notesPaddingY + idx * noteLineHeight + noteLineHeight / 2;
    ctx.fillText(note, 18, lineY);
  });

  // Subtle 1px outer frame matching screenshot
  ctx.strokeStyle = "#1a2a47";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, totalHeight - 1);

  return canvas;
}

export async function renderQuoteSheetToBlob(data: QuoteSheetData, scale = 2): Promise<Blob> {
  const canvas = renderQuoteSheetToCanvas(data, scale);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("生成 PNG 图片失败"));
      }
    }, "image/png");
  });
}

export async function downloadQuoteSheetPng(data: QuoteSheetData): Promise<void> {
  const blob = await renderQuoteSheetToBlob(data, 2);
  const url = URL.createObjectURL(blob);
  const dateCompact = data.quoteDate.replace(/\//g, "");
  const fileName = `${data.securityName}_${data.fullCode}_${dateCompact}.png`;

  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyQuoteSheetImage(data: QuoteSheetData): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    throw new Error("当前浏览器环境不支持复制图片，请使用下载 PNG");
  }
  const blob = await renderQuoteSheetToBlob(data, 2);
  await navigator.clipboard.write([
    new ClipboardItem({
      "image/png": blob,
    }),
  ]);
}

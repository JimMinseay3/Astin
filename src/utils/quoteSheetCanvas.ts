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
  const trimmed = structureName.trim();
  const simpleMatch = trimmed.match(/^(?:S)?(\d{2,3}(?:\.\d+)?)(?:%?\s*call)?$/i);
  if (simpleMatch) {
    return `${simpleMatch[1]}% call`;
  }
  return trimmed;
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderQuoteSheetToCanvas(data: QuoteSheetData, scale = 2): HTMLCanvasElement {
  const width = 680;
  const paddingX = 36;
  const paddingTop = 32;
  const paddingBottom = 30;
  const headerHeight = 56;
  const cols = 3;
  const gapX = 16;
  const gapY = 16;
  const cardWidth = (width - paddingX * 2 - gapX * (cols - 1)) / cols;
  const cardHeight = 136;

  const rowCount = Math.max(1, Math.ceil(data.cards.length / cols));
  const gridHeight =
    data.cards.length > 0
      ? rowCount * cardHeight + (rowCount - 1) * gapY
      : 96;

  const notesTopGap = 24;
  const notesBoxPaddingY = 16;
  const noteLineHeight = 24;
  const notesHeight = notesBoxPaddingY * 2 + data.notes.length * noteLineHeight;

  const totalHeight =
    paddingTop + headerHeight + 20 + gridHeight + notesTopGap + notesHeight + paddingBottom;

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

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, totalHeight);

  // Top accent bar
  const topGrad = ctx.createLinearGradient(0, 0, width, 0);
  topGrad.addColorStop(0, "#1d4ed8");
  topGrad.addColorStop(1, "#0ea5e9");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, 6);

  // Header
  const headerY = paddingTop;
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 22px ${fontFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${data.securityName}  ${data.fullCode}`, paddingX, headerY + 20);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 13px ${fontFamily}`;
  ctx.textAlign = "right";
  ctx.fillText(`报价时间：${data.quoteDate}`, width - paddingX, headerY + 21);

  // Header divider
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(paddingX, headerY + headerHeight);
  ctx.lineTo(width - paddingX, headerY + headerHeight);
  ctx.stroke();

  // Grid cards
  const gridStartY = headerY + headerHeight + 20;

  if (data.cards.length === 0) {
    drawRoundedRect(ctx, paddingX, gridStartY, width - paddingX * 2, gridHeight, 12);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = `500 14px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("暂无有效报价项", width / 2, gridStartY + gridHeight / 2);
  } else {
    data.cards.forEach((card, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = paddingX + col * (cardWidth + gapX);
      const y = gridStartY + row * (cardHeight + gapY);
      const centerX = x + cardWidth / 2;

      // Card container
      drawRoundedRect(ctx, x, y, cardWidth, cardHeight, 12);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tenor pill
      ctx.fillStyle = "#eff6ff";
      drawRoundedRect(ctx, centerX - 28, y + 14, 56, 22, 11);
      ctx.fill();

      ctx.fillStyle = "#1d4ed8";
      ctx.font = `700 13px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(card.tenor, centerX, y + 25);

      // Rate (primary highlight)
      ctx.fillStyle = "#0f172a";
      ctx.font = `800 26px ${fontFamily}`;
      ctx.fillText(card.rateText, centerX, y + 64);

      // Structure (e.g. 100% call)
      ctx.fillStyle = "#334155";
      ctx.font = `600 13px ${fontFamily}`;
      ctx.fillText(card.structureText, centerX, y + 95);

      // Fastest exercise
      ctx.fillStyle = "#64748b";
      ctx.font = `500 11.5px ${fontFamily}`;
      ctx.fillText(card.exerciseText, centerX, y + 117);
    });
  }

  // Notes section
  const notesY = gridStartY + gridHeight + notesTopGap;
  drawRoundedRect(ctx, paddingX, notesY, width - paddingX * 2, notesHeight, 10);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#475569";
  ctx.font = `500 12.5px ${fontFamily}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  data.notes.forEach((note, idx) => {
    const lineY = notesY + notesBoxPaddingY + idx * noteLineHeight + noteLineHeight / 2;
    ctx.fillText(note, paddingX + 18, lineY);
  });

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

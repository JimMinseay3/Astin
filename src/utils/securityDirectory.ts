import { ref } from "vue";
import * as XLSX from "xlsx";
import { formatFullSecurityCode } from "./securityCode";

export interface SecurityDirectoryEntry {
  code: string; // Normalized full code, e.g. "605318.SH"
  bareCode: string; // Bare code without suffix, e.g. "605318"
  name: string;
}

const STORAGE_KEY = "astin_ths_directory_v1";

function normalizeThsCode(raw: string): string {
  let s = String(raw || "").trim().toUpperCase();
  if (!s) return "";

  // Strip common Excel text-quote prefixes like '600519 or ="600519"
  s = s.replace(/^['"=]+/, "").replace(/["']+$/, "").trim();

  // Handle prefixes like SH600519 / SZ000001 / BJ430047 / HK00700 / SH.600519
  const prefixMatch = s.match(/^(SH|SZ|BJ|HK)\.?([0-9]{5,6}(?:IDX)?)$/);
  if (prefixMatch) {
    return `${prefixMatch[2]}.${prefixMatch[1]}`;
  }

  // Handle 5-digit HK codes (e.g. 00285, 01810, 00700.HK)
  if (/^\d{5}(?:\.HK)?$/.test(s)) {
    return formatFullSecurityCode(s);
  }

  // Handle pure numeric codes that lost leading zeros (e.g. Excel number 1 -> 000001)
  if (/^\d{1,4}$/.test(s)) {
    s = s.padStart(6, "0");
  }

  // Must contain 5-digit HK or 6-digit A-share (or 6 digits + IDX)
  if (!/^\d{6}(?:IDX)?(?:\.(?:SH|SZ|BJ))?$/.test(s)) {
    return "";
  }

  return formatFullSecurityCode(s);
}

function toEntry(rawCode: string, rawName: string): SecurityDirectoryEntry | null {
  const code = normalizeThsCode(rawCode);
  const name = String(rawName || "").trim();
  if (!code || !name) return null;
  const bareCode = code.split(".")[0];
  return { code, bareCode, name };
}

function loadStoredDirectory(): SecurityDirectoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: SecurityDirectoryEntry[] = [];
    for (const item of parsed) {
      if (item && typeof item.code === "string" && typeof item.name === "string") {
        const entry = toEntry(item.code, item.name);
        if (entry) list.push(entry);
      }
    }
    return list;
  } catch {
    return [];
  }
}

let cachedDirectory: SecurityDirectoryEntry[] = loadStoredDirectory();
export const thsDirectoryCount = ref<number>(cachedDirectory.length);

function saveDirectory(entries: SecurityDirectoryEntry[]) {
  cachedDirectory = entries;
  thsDirectoryCount.value = entries.length;
  try {
    // Store compact [code, name] pairs or minimal objects
    const compact = entries.map((e) => ({ code: e.code, name: e.name }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch (err) {
    console.warn("Failed to persist THS directory to localStorage:", err);
  }
}

export function clearTongHuaShunDirectory() {
  saveDirectory([]);
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // Check UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes);
  }
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  // If replacement characters appear, fallback to GB18030 (Windows TongHuaShun default export)
  if (utf8.includes("\uFFFD")) {
    try {
      return new TextDecoder("gb18030").decode(bytes);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function parseDelimitedTextToRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  // Detect delimiter: tab is standard for TongHuaShun .txt/.xls text exports, else comma
  const sample = lines[0];
  const sep = sample.includes("\t") ? "\t" : ",";
  return lines.map((line) =>
    line.split(sep).map((cell) => cell.trim().replace(/^"(.*)"$/, "$1").trim())
  );
}

function extractEntriesFromRows(rows: any[][]): SecurityDirectoryEntry[] {
  if (!rows || rows.length === 0) return [];

  let codeCol = -1;
  let nameCol = -1;
  let startRow = 0;

  // 1. Try to locate header row within first 5 rows
  const scanLimit = Math.min(5, rows.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r] || [];
    let foundCode = -1;
    let foundName = -1;
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? "").trim();
      if (foundCode === -1 && /代码|code|symbol|ticker/i.test(cell)) {
        foundCode = c;
      } else if (foundName === -1 && /名称|简称|name|标的/i.test(cell)) {
        foundName = c;
      }
    }
    if (foundCode !== -1 && foundName !== -1) {
      codeCol = foundCode;
      nameCol = foundName;
      startRow = r + 1;
      break;
    }
  }

  // 2. Fallback: infer columns by scanning data values
  if (codeCol === -1 || nameCol === -1) {
    const sampleRows = rows.slice(0, Math.min(20, rows.length));
    const maxCols = sampleRows.reduce((m, r) => Math.max(m, r?.length || 0), 0);
    for (let c = 0; c < maxCols; c++) {
      let codeHits = 0;
      for (const r of sampleRows) {
        if (normalizeThsCode(String(r?.[c] ?? ""))) codeHits++;
      }
      if (codeHits >= Math.max(1, Math.floor(sampleRows.length * 0.4))) {
        codeCol = c;
        break;
      }
    }
    if (codeCol !== -1) {
      // Usually the next column is name, or the column with Chinese characters
      for (let c = 0; c < maxCols; c++) {
        if (c === codeCol) continue;
        let nameHits = 0;
        for (const r of sampleRows) {
          const val = String(r?.[c] ?? "").trim();
          if (val && /[\u4e00-\u9fa5A-Za-z]/.test(val) && !normalizeThsCode(val)) {
            nameHits++;
          }
        }
        if (nameHits >= Math.max(1, Math.floor(sampleRows.length * 0.4))) {
          nameCol = c;
          break;
        }
      }
    }
    startRow = 0;
  }

  if (codeCol === -1 || nameCol === -1) return [];

  const map = new Map<string, SecurityDirectoryEntry>();
  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const entry = toEntry(String(row[codeCol] ?? ""), String(row[nameCol] ?? ""));
    if (entry) {
      map.set(entry.code, entry);
    }
  }
  return Array.from(map.values());
}

/**
 * Import TongHuaShun (同花顺) exported stock/ETF code-name file (.xlsx / .xls / .csv / .txt).
 * Merges into existing local directory (newer entries overwrite same code).
 */
export async function importTongHuaShunFile(
  file: File
): Promise<{ importedCount: number; totalCount: number }> {
  const buffer = await file.arrayBuffer();
  const lowerName = file.name.toLowerCase();
  let rows: any[][] = [];

  if (lowerName.endsWith(".csv") || lowerName.endsWith(".txt")) {
    const text = decodeTextBuffer(buffer);
    rows = parseDelimitedTextToRows(text);
  } else {
    // .xlsx or .xls (note: TongHuaShun sometimes exports tab-separated text with .xls extension)
    try {
      const wb = XLSX.read(buffer, { type: "array", raw: false });
      const firstSheet = wb.SheetNames[0];
      if (firstSheet) {
        rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], {
          header: 1,
          defval: "",
        }) as any[][];
      }
    } catch {
      rows = [];
    }

    // Fallback if .xls is actually GBK tab-separated text
    if (rows.length <= 1) {
      const text = decodeTextBuffer(buffer);
      const textRows = parseDelimitedTextToRows(text);
      if (textRows.length > rows.length) {
        rows = textRows;
      }
    }
  }

  const parsed = extractEntriesFromRows(rows);
  if (parsed.length === 0) {
    throw new Error("未识别到有效的标的代码与名称列，请确认文件包含「代码」和「名称」两列");
  }

  const merged = new Map<string, SecurityDirectoryEntry>();
  for (const existing of cachedDirectory) {
    merged.set(existing.code, existing);
  }
  for (const item of parsed) {
    merged.set(item.code, item);
  }

  const finalEntries = Array.from(merged.values());
  saveDirectory(finalEntries);
  return {
    importedCount: parsed.length,
    totalCount: finalEntries.length,
  };
}

function buildCombinedPool(extraRecords?: any[]): SecurityDirectoryEntry[] {
  const map = new Map<string, SecurityDirectoryEntry>();

  // 1. History records as baseline
  if (Array.isArray(extraRecords)) {
    for (const rec of extraRecords) {
      const entry = toEntry(rec?.securityCode || "", rec?.securityName || "");
      if (entry) map.set(entry.code, entry);
    }
  }

  // 2. Imported TongHuaShun directory overrides / extends baseline
  for (const entry of cachedDirectory) {
    map.set(entry.code, entry);
  }

  return Array.from(map.values());
}

export function searchSecurityDirectory(
  query: string,
  mode: "code" | "name",
  extraRecords?: any[],
  limit = 12
): SecurityDirectoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const pool = buildCombinedPool(extraRecords);
  const exact: SecurityDirectoryEntry[] = [];
  const prefix: SecurityDirectoryEntry[] = [];
  const partial: SecurityDirectoryEntry[] = [];

  for (const item of pool) {
    const codeLower = item.code.toLowerCase();
    const bareLower = item.bareCode.toLowerCase();
    const nameLower = item.name.toLowerCase();

    if (mode === "code") {
      if (codeLower === q || bareLower === q) {
        exact.push(item);
      } else if (bareLower.startsWith(q) || codeLower.startsWith(q)) {
        prefix.push(item);
      } else if (codeLower.includes(q) || nameLower.includes(q)) {
        partial.push(item);
      }
    } else {
      if (nameLower === q) {
        exact.push(item);
      } else if (nameLower.startsWith(q)) {
        prefix.push(item);
      } else if (nameLower.includes(q) || bareLower.includes(q)) {
        partial.push(item);
      }
    }
  }

  return [...exact, ...prefix, ...partial].slice(0, limit);
}

export function findExactSecurityByCode(
  rawCode: string,
  extraRecords?: any[]
): SecurityDirectoryEntry | null {
  const q = rawCode.trim().toUpperCase();
  if (!q) return null;
  const normalized = normalizeThsCode(q);
  const bare = q.split(".")[0];
  const pool = buildCombinedPool(extraRecords);

  return (
    pool.find((e) => (normalized && e.code === normalized) || e.bareCode === bare) ||
    null
  );
}

export function findExactSecurityByName(
  rawName: string,
  extraRecords?: any[]
): SecurityDirectoryEntry | null {
  const q = rawName.trim().toLowerCase();
  if (!q) return null;
  const pool = buildCombinedPool(extraRecords);
  return pool.find((e) => e.name.toLowerCase() === q) || null;
}

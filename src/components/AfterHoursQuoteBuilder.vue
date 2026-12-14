<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import {
  Check,
  Copy,
  Download,
  Plus,
  RotateCcw,
  Upload,
  X,
  ImagePlus,
} from "lucide-vue-next";
import {
  copyQuoteSheetImage,
  downloadQuoteSheetPng,
  formatQuoteDate,
  renderQuoteSheetToCanvas,
  type QuoteSheetCard,
  type QuoteSheetData,
} from "../utils/quoteSheetCanvas";
import {
  calcQuoteValidity,
  formatFullSecurityCode,
  getInvalidationThresholdPct,
  getKnockoutRule,
  getSecurityMarketInfo,
} from "../utils/securityCode";
import { ensureDailyMarketLimits } from "../utils/marketLimitCache";
import {
  findExactSecurityByCode,
  findExactSecurityByName,
  importTongHuaShunFile,
  searchSecurityDirectory,
  thsDirectoryCount,
  type SecurityDirectoryEntry,
} from "../utils/securityDirectory";
import { apiFetchMarketMeta, apiFetchSecurityPool } from "../utils/apiBridge";
import { useToast } from "../composables/useToast";

const props = defineProps<{
  historyRecords?: any[];
  token?: string;
  globalMarkup?: number;
}>();

const toast = useToast();
const DRAFT_STORAGE_KEY = "astin_after_hours_draft_v1";

interface AfterHoursDraft {
  securityName: string;
  fullCode: string;
  quoteDate: string;
  tOneEnabled: boolean;
  dividendAdjust: boolean;
  extraMarkup: number;
  cards: QuoteSheetCard[];
  notesText: string;
  notesManuallyEdited: boolean;
}

const buildDefaultNotes = (
  code: string,
  name: string,
  dividendAdjust: boolean
): string => {
  const knockout = getKnockoutRule(code, name);
  const thresholdPct = getInvalidationThresholdPct(code, name);
  const dividendLine = dividendAdjust ? "现金分红调整期初价" : "现金分红不调整期初价";
  return [
    `· ${knockout}`,
    `· 盘中股价涨跌${thresholdPct}%以上本报价无效`,
    `· ${dividendLine}`,
  ].join("\n");
};

const createPresetCards = (
  tenors: string[],
  tOne: boolean,
  structure = "100% call"
): QuoteSheetCard[] => {
  const ex = tOne ? "最快行权：T+1" : "最快行权：T+5";
  return tenors.map((tenor) => ({
    tenor,
    rateText: "",
    structureText: structure,
    exerciseText: ex,
  }));
};

const createEmptyDraft = (): AfterHoursDraft => {
  const today = formatQuoteDate();
  return {
    securityName: "",
    fullCode: "",
    quoteDate: today,
    tOneEnabled: false,
    dividendAdjust: false,
    extraMarkup: 0,
    cards: createPresetCards(["1M", "2M", "3M"], false),
    notesText: buildDefaultNotes("", "", false),
    notesManuallyEdited: false,
  };
};

const loadDraft = (): AfterHoursDraft => {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return createEmptyDraft();
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return {
        ...createEmptyDraft(),
        ...parsed,
        quoteDate: parsed.quoteDate || formatQuoteDate(),
        cards: Array.isArray(parsed.cards) && parsed.cards.length > 0
          ? parsed.cards
          : createPresetCards(["1M", "2M", "3M"], Boolean(parsed.tOneEnabled)),
      };
    }
  } catch {
    // ignore corrupted draft
  }
  return createEmptyDraft();
};

const draft = reactive<AfterHoursDraft>(loadDraft());

// Persist draft automatically
watch(
  draft,
  () => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore quota error
    }
  },
  { deep: true }
);

const securityMarketInfo = computed(() =>
  getSecurityMarketInfo(draft.fullCode, draft.securityName)
);

// Auto-refresh knockout & invalidation notes whenever security changes
let lastTrackedRawCode = draft.fullCode.trim().toUpperCase().split(".")[0];

watch(
  () => [draft.fullCode, draft.securityName, draft.dividendAdjust] as const,
  async ([code, name, divAdj]) => {
    const cleanCode = String(code || "").trim();
    const rawCode = cleanCode.toUpperCase().split(".")[0];

    // Switching to a different security code re-enables automatic rule detection
    if (rawCode && rawCode !== lastTrackedRawCode) {
      lastTrackedRawCode = rawCode;
      draft.notesManuallyEdited = false;
    }

    if (cleanCode) {
      await ensureDailyMarketLimits([cleanCode]);
    }
    if (!draft.notesManuallyEdited) {
      draft.notesText = buildDefaultNotes(
        cleanCode,
        String(name || ""),
        Boolean(divAdj)
      );
    }
  }
);

const setExerciseMode = (isTOne: boolean) => {
  draft.tOneEnabled = isTOne;
  const ex = isTOne ? "最快行权：T+1" : "最快行权：T+5";
  for (const card of draft.cards) {
    card.exerciseText = ex;
  }
};

const setDividendAdjust = (adjust: boolean) => {
  draft.dividendAdjust = adjust;
  const targetLine = adjust ? "· 现金分红调整期初价" : "· 现金分红不调整期初价";
  const lines = draft.notesText.split(/\r?\n/);
  const idx = lines.findIndex((l) => l.includes("现金分红"));
  if (idx >= 0) {
    lines[idx] = targetLine;
    draft.notesText = lines.join("\n");
  } else if (!draft.notesManuallyEdited) {
    draft.notesText = buildDefaultNotes(draft.fullCode, draft.securityName, adjust);
  }
};

const applyTenorPreset = (tenors: string[]) => {
  draft.cards = createPresetCards(tenors, draft.tOneEnabled);
};

const addCard = () => {
  const defaultTenors = ["1M", "2M", "3M", "6M", "2W", "9M", "12M"];
  const used = new Set(draft.cards.map((c) => c.tenor.trim().toUpperCase()));
  const nextTenor = defaultTenors.find((t) => !used.has(t)) || "1M";
  draft.cards.push({
    tenor: nextTenor,
    rateText: "",
    structureText: "100% call",
    exerciseText: draft.tOneEnabled ? "最快行权：T+1" : "最快行权：T+5",
  });
};

const removeCard = (idx: number) => {
  draft.cards.splice(idx, 1);
};

const resetNotesToDefault = () => {
  draft.notesManuallyEdited = false;
  draft.notesText = buildDefaultNotes(
    draft.fullCode,
    draft.securityName,
    draft.dividendAdjust
  );
};

const handleResetAll = () => {
  Object.assign(draft, createEmptyDraft());
};

const applyGlobalMarkup = () => {
  if (typeof props.globalMarkup === "number" && Number.isFinite(props.globalMarkup)) {
    draft.extraMarkup = props.globalMarkup;
  }
};

// Bidirectional lookup (THS directory + history + Adentrd fallback)
const activeLookupField = ref<"name" | "code" | null>(null);
const lookupSuggestions = ref<SecurityDirectoryEntry[]>([]);
let remoteSearchTimer: ReturnType<typeof setTimeout> | null = null;
let remoteSearchSeq = 0;

const runLookup = (field: "name" | "code", rawQuery: string) => {
  const q = rawQuery.trim();
  if (!q) {
    lookupSuggestions.value = [];
    return;
  }

  const localMatches = searchSecurityDirectory(q, field, props.historyRecords, 12);
  lookupSuggestions.value = localMatches;

  let foundExact = false;
  if (field === "code") {
    const exact = findExactSecurityByCode(q, props.historyRecords);
    if (exact) {
      draft.securityName = exact.name;
      foundExact = true;
    }
  } else {
    const exact = findExactSecurityByName(q, props.historyRecords);
    if (exact) {
      draft.fullCode = exact.code;
      foundExact = true;
    }
  }

  if (remoteSearchTimer) clearTimeout(remoteSearchTimer);
  const seq = ++remoteSearchSeq;

  // Fallback 1: Public quote API for any 5-digit HK or 6-digit A-share/ETF code (works even without login or THS import)
  const bareUpper = q.toUpperCase().split(".")[0];
  if (field === "code" && !foundExact && /^\d{5,6}$/.test(bareUpper)) {
    remoteSearchTimer = setTimeout(async () => {
      try {
        const metaRes = await apiFetchMarketMeta([bareUpper]);
        if (seq !== remoteSearchSeq) return;
        const meta = metaRes?.success ? metaRes.data?.[bareUpper] : null;
        if (meta?.name) {
          draft.securityName = meta.name;
          const full = formatFullSecurityCode(bareUpper);
          if (!lookupSuggestions.value.some((s) => s.code === full)) {
            lookupSuggestions.value = [
              { code: full, bareCode: bareUpper, name: meta.name },
              ...lookupSuggestions.value,
            ].slice(0, 12);
          }
          return;
        }
      } catch {
        // continue to Adentrd fallback
      }

      // If Tencent missed and token exists, try Adentrd pool
      if (props.token) {
        try {
          const res: any = await apiFetchSecurityPool(q, props.token);
          if (seq !== remoteSearchSeq) return;
          const list =
            res?.success && res?.data?.success && Array.isArray(res.data.data)
              ? res.data.data
              : [];
          const exactItem = list.find(
            (it: any) =>
              String(it.securityCode || "").trim().toUpperCase().split(".")[0] === bareUpper
          );
          if (exactItem?.securityName) {
            draft.securityName = String(exactItem.securityName).trim();
          }
        } catch {
          // silent
        }
      }
    }, 180);
    return;
  }

  // Fallback 2: Adentrd security pool search when logged in (handles Name -> Code and partial searches)
  if (localMatches.length < 5 && props.token && q.length >= 2) {
    remoteSearchTimer = setTimeout(async () => {
      try {
        const res: any = await apiFetchSecurityPool(q, props.token || "");
        if (seq !== remoteSearchSeq) return;
        const list =
          res?.success && res?.data?.success && Array.isArray(res.data.data)
            ? res.data.data
            : [];
        if (list.length === 0) return;

        const merged = new Map<string, SecurityDirectoryEntry>();
        for (const item of lookupSuggestions.value) {
          merged.set(item.code, item);
        }
        for (const item of list) {
          const fullCode = formatFullSecurityCode(item.securityCode || "");
          const name = String(item.securityName || "").trim();
          if (fullCode && name && !merged.has(fullCode)) {
            merged.set(fullCode, {
              code: fullCode,
              bareCode: fullCode.split(".")[0],
              name,
            });
          }
        }
        const mergedList = Array.from(merged.values()).slice(0, 12);
        if (activeLookupField.value === field) {
          lookupSuggestions.value = mergedList;
        }

        // Auto-fill paired field on exact match from Adentrd
        if (field === "name" && !foundExact) {
          const exact = mergedList.find(
            (e) => e.name.toLowerCase() === q.toLowerCase()
          );
          if (exact) {
            draft.fullCode = exact.code;
          }
        } else if (field === "code" && !foundExact) {
          const exact = mergedList.find((e) => e.bareCode === bareUpper);
          if (exact) {
            draft.securityName = exact.name;
          }
        }
      } catch {
        // silent fallback
      }
    }, 220);
  }
};

const handleNameInput = () => {
  activeLookupField.value = "name";
  runLookup("name", draft.securityName);
};

const handleCodeInput = () => {
  activeLookupField.value = "code";
  runLookup("code", draft.fullCode);
};

const handleSelectSuggestion = (entry: SecurityDirectoryEntry) => {
  draft.fullCode = entry.code;
  draft.securityName = entry.name;
  activeLookupField.value = null;
  lookupSuggestions.value = [];
};

const handleFieldBlur = (field: "name" | "code") => {
  setTimeout(async () => {
    if (activeLookupField.value === field) {
      activeLookupField.value = null;
    }
    if (field === "code" && draft.fullCode.trim()) {
      draft.fullCode = formatFullSecurityCode(draft.fullCode);
      const exact = findExactSecurityByCode(draft.fullCode, props.historyRecords);
      if (exact) {
        draft.securityName = exact.name;
      } else {
        const bare = draft.fullCode.split(".")[0];
        if (/^\d{5,6}$/.test(bare)) {
          try {
            const metaRes = await apiFetchMarketMeta([bare]);
            const meta = metaRes?.success ? metaRes.data?.[bare] : null;
            if (meta?.name) {
              draft.securityName = meta.name;
            }
          } catch {
            // silent
          }
        }
      }
    } else if (field === "name" && draft.securityName.trim()) {
      const exact = findExactSecurityByName(draft.securityName, props.historyRecords);
      if (exact) {
        draft.fullCode = exact.code;
      }
    }
  }, 160);
};

// TongHuaShun import
const importingThs = ref(false);
const thsFileInputRef = ref<HTMLInputElement | null>(null);

const triggerThsImport = () => {
  thsFileInputRef.value?.click();
};

const handleThsFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  importingThs.value = true;
  try {
    const result = await importTongHuaShunFile(file);
    toast.success(
      "同花顺数据导入成功",
      `本次解析 ${result.importedCount} 条，当前词库共 ${result.totalCount} 条标的`
    );
  } catch (err: any) {
    toast.error("导入失败", err?.message || "无法解析所选文件");
  } finally {
    importingThs.value = false;
    input.value = "";
  }
};

// Format rate with optional extraMarkup + auto "%"
const formatFinalRate = (rawRate: string, markup: number): string => {
  const trimmed = rawRate.trim();
  if (!trimmed) return "--";
  const cleaned = trimmed.replace(/%$/, "").trim();
  const num = Number(cleaned);
  if (Number.isFinite(num)) {
    const m = Number.isFinite(markup) ? markup : 0;
    return `${(num + m).toFixed(2)}%`;
  }
  return trimmed.endsWith("%") ? trimmed : `${trimmed}%`;
};

const finalSheetData = computed<QuoteSheetData>(() => {
  const markup =
    typeof draft.extraMarkup === "number" && Number.isFinite(draft.extraMarkup)
      ? draft.extraMarkup
      : 0;
  const notes = draft.notesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    securityName: draft.securityName.trim() || "标的名称",
    fullCode: draft.fullCode.trim()
      ? formatFullSecurityCode(draft.fullCode)
      : "000000.SH",
    quoteDate: draft.quoteDate.trim() || formatQuoteDate(),
    cards: draft.cards.map((c) => ({
      tenor: c.tenor.trim() || "1M",
      rateText: formatFinalRate(c.rateText, markup),
      structureText: c.structureText.trim() || "100% call",
      exerciseText:
        c.exerciseText.trim() ||
        (draft.tOneEnabled ? "最快行权：T+1" : "最快行权：T+5"),
    })),
    notes,
    validity: calcQuoteValidity({
      code: draft.fullCode,
      name: draft.securityName,
    }),
  };
});

// Live rendered preview image
const previewDataUrl = ref("");
let previewTimer: ReturnType<typeof setTimeout> | null = null;

const refreshPreviewImage = () => {
  try {
    const canvas = renderQuoteSheetToCanvas(finalSheetData.value, 2);
    previewDataUrl.value = canvas.toDataURL("image/png");
  } catch (err) {
    console.error("Failed to render after-hours preview:", err);
  }
};

watch(
  finalSheetData,
  () => {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(refreshPreviewImage, 80);
  },
  { deep: true }
);

onMounted(() => {
  refreshPreviewImage();
});

const imageCopied = ref(false);
const handleCopyImage = async () => {
  try {
    await copyQuoteSheetImage(finalSheetData.value);
    imageCopied.value = true;
    toast.success("已生成并复制报价图", `${finalSheetData.value.securityName} ${finalSheetData.value.fullCode}`);
    setTimeout(() => {
      imageCopied.value = false;
    }, 2000);
  } catch (err: any) {
    toast.error("复制图片失败", err?.message || "请尝试下载 PNG");
  }
};

const handleDownloadPng = async () => {
  try {
    await downloadQuoteSheetPng(finalSheetData.value);
    toast.success("已下载 PNG 报价图", `${finalSheetData.value.securityName} ${finalSheetData.value.fullCode}`);
  } catch (err: any) {
    toast.error("下载失败", err?.message || String(err));
  }
};
</script>

<template>
  <div class="w-full space-y-5 pb-12">
    <!-- Top Header & Controls -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <ImagePlus class="w-4 h-4 text-zinc-400" />
        <h2 class="text-sm font-semibold text-zinc-100">盘后自由制图</h2>
        <span
          v-if="securityMarketInfo.marketLabel"
          class="text-[11px] px-2 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-zinc-800"
        >
          {{ securityMarketInfo.marketLabel }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- TongHuaShun Import -->
        <input
          ref="thsFileInputRef"
          type="file"
          accept=".xlsx,.xls,.csv,.txt"
          class="hidden"
          @change="handleThsFileChange"
        />
        <button
          type="button"
          @click="triggerThsImport"
          :disabled="importingThs"
          class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium transition-colors"
          title="导入同花顺代码名称表 (.xlsx/.xls/.csv/.txt)"
        >
          <Upload class="w-3.5 h-3.5 text-zinc-400" />
          <span>{{ importingThs ? "导入中..." : "导入同花顺数据" }}</span>
          <span
            v-if="thsDirectoryCount > 0"
            class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/80 tabular-nums"
          >
            {{ thsDirectoryCount }}
          </span>
        </button>

        <!-- Extra Markup -->
        <div
          class="flex items-center bg-[#111113] border border-zinc-800 rounded-md px-2.5 py-1 shrink-0"
          title="附加加价（自动叠加到右侧预览与导出图片的费率上，0 表示直接按录入费率出图）"
        >
          <span class="text-[11px] font-medium text-zinc-400 mr-1.5 whitespace-nowrap">加价</span>
          <span class="text-[11px] font-mono text-zinc-500 mr-0.5">+</span>
          <input
            v-model.number="draft.extraMarkup"
            type="number"
            step="0.1"
            placeholder="0.0"
            class="w-11 bg-transparent border-none outline-none text-xs font-mono font-semibold text-zinc-100 text-center tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span class="text-[11px] font-mono text-zinc-500 ml-0.5">%</span>
          <button
            v-if="typeof globalMarkup === 'number' && globalMarkup !== draft.extraMarkup && globalMarkup !== 0"
            type="button"
            @click="applyGlobalMarkup"
            class="ml-1.5 pl-1.5 border-l border-zinc-800 text-[10px] text-zinc-400 hover:text-zinc-100 whitespace-nowrap"
            title="同步全局加价"
          >
            同步全局(+{{ globalMarkup }}%)
          </button>
        </div>

        <!-- T+5 / T+1 Toggle -->
        <div class="flex items-center bg-[#111113] p-0.5 rounded-md border border-zinc-800">
          <button
            type="button"
            @click="setExerciseMode(false)"
            class="px-2.5 py-1 rounded text-xs font-mono transition-colors"
            :class="
              !draft.tOneEnabled
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            T+5
          </button>
          <button
            type="button"
            @click="setExerciseMode(true)"
            class="px-2.5 py-1 rounded text-xs font-mono transition-colors"
            :class="
              draft.tOneEnabled
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            T+1
          </button>
        </div>

        <!-- Dividend Adjust Toggle -->
        <div class="flex items-center bg-[#111113] p-0.5 rounded-md border border-zinc-800">
          <button
            type="button"
            @click="setDividendAdjust(false)"
            class="px-2.5 py-1 rounded text-xs transition-colors"
            :class="
              !draft.dividendAdjust
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            分红不调
          </button>
          <button
            type="button"
            @click="setDividendAdjust(true)"
            class="px-2.5 py-1 rounded text-xs transition-colors"
            :class="
              draft.dividendAdjust
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            分红调整
          </button>
        </div>

        <button
          type="button"
          @click="handleResetAll"
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 text-xs transition-colors"
          title="清空并重置表单"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>重置</span>
        </button>
      </div>
    </div>

    <!-- Main 2-Column Workspace -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <!-- Left: Editor (7 cols) -->
      <div class="lg:col-span-7 linear-panel rounded-lg p-5 space-y-5">
        <!-- Row 1: Security Name, Code, Date -->
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3.5 pb-4 border-b border-zinc-800">
          <!-- 标的名称 -->
          <div class="sm:col-span-4 space-y-1 relative">
            <label class="text-[11px] font-medium text-zinc-400 block">标的名称</label>
            <input
              v-model="draft.securityName"
              @input="handleNameInput"
              @focus="handleNameInput"
              @blur="handleFieldBlur('name')"
              type="text"
              placeholder="输入名称检索，如：中国卫星"
              class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-3 py-2 text-sm font-medium text-zinc-100 placeholder:text-zinc-600 focus:outline-none transition-colors"
            />
            <div
              v-if="activeLookupField === 'name' && lookupSuggestions.length > 0"
              class="absolute z-30 left-0 right-0 top-full mt-1 bg-[#111113] border border-zinc-700 rounded-md shadow-xl max-h-56 overflow-y-auto custom-scrollbar"
            >
              <button
                v-for="item in lookupSuggestions"
                :key="item.code"
                type="button"
                @mousedown.prevent="handleSelectSuggestion(item)"
                class="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-zinc-800 transition-colors border-b border-zinc-800/60 last:border-b-0"
              >
                <span class="text-zinc-100 font-medium truncate">{{ item.name }}</span>
                <span class="text-zinc-400 font-mono shrink-0">{{ item.code }}</span>
              </button>
            </div>
          </div>

          <!-- 标的代码 -->
          <div class="sm:col-span-4 space-y-1 relative">
            <label class="text-[11px] font-medium text-zinc-400 block">标的代码</label>
            <input
              v-model="draft.fullCode"
              @input="handleCodeInput"
              @focus="handleCodeInput"
              @blur="handleFieldBlur('code')"
              type="text"
              placeholder="输入代码检索，如：600118 / 01810"
              class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-3 py-2 text-sm font-mono font-semibold text-zinc-100 placeholder:text-zinc-600 focus:outline-none transition-colors"
            />
            <div
              v-if="activeLookupField === 'code' && lookupSuggestions.length > 0"
              class="absolute z-30 left-0 right-0 top-full mt-1 bg-[#111113] border border-zinc-700 rounded-md shadow-xl max-h-56 overflow-y-auto custom-scrollbar"
            >
              <button
                v-for="item in lookupSuggestions"
                :key="item.code"
                type="button"
                @mousedown.prevent="handleSelectSuggestion(item)"
                class="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-zinc-800 transition-colors border-b border-zinc-800/60 last:border-b-0"
              >
                <span class="text-zinc-100 font-mono shrink-0">{{ item.code }}</span>
                <span class="text-zinc-400 truncate">{{ item.name }}</span>
              </button>
            </div>
          </div>

          <!-- 报价时间 -->
          <div class="sm:col-span-4 space-y-1">
            <label class="text-[11px] font-medium text-zinc-400 block">报价时间</label>
            <input
              v-model="draft.quoteDate"
              type="text"
              placeholder="YYYY/MM/DD"
              class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-3 py-2 text-sm font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none transition-colors"
            />
          </div>
        </div>

        <!-- Row 2: Quote Cards Editor -->
        <div class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-medium text-zinc-400">报价项明细</span>
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                @click="applyTenorPreset(['2W', '1M', '2M'])"
                class="px-2 py-1 rounded text-[11px] font-mono bg-[#09090b] border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
              >
                2W/1M/2M
              </button>
              <button
                type="button"
                @click="applyTenorPreset(['1M', '2M', '3M'])"
                class="px-2 py-1 rounded text-[11px] font-mono bg-[#09090b] border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
              >
                1M/2M/3M
              </button>
              <button
                type="button"
                @click="applyTenorPreset(['1M', '2M', '3M', '6M'])"
                class="px-2 py-1 rounded text-[11px] font-mono bg-[#09090b] border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
              >
                1M/2M/3M/6M
              </button>
              <button
                type="button"
                @click="addCard"
                class="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 transition-colors"
              >
                <Plus class="w-3.5 h-3.5" />
                <span>新增一项</span>
              </button>
            </div>
          </div>

          <div v-if="draft.cards.length > 0" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div
              v-for="(card, idx) in draft.cards"
              :key="idx"
              class="relative bg-[#09090b] border border-zinc-800 rounded-md p-3 space-y-2 group"
            >
              <button
                type="button"
                @click="removeCard(idx)"
                class="absolute top-2 right-2 p-0.5 text-zinc-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                title="移除此报价项"
              >
                <X class="w-3.5 h-3.5" />
              </button>

              <input
                v-model="card.tenor"
                type="text"
                placeholder="期限 (1M)"
                class="w-20 mx-auto block text-center bg-zinc-900 border border-zinc-800 focus:border-zinc-500 rounded px-2 py-0.5 text-xs font-mono font-semibold text-zinc-200 focus:outline-none"
              />
              <div class="relative">
                <input
                  v-model="card.rateText"
                  type="text"
                  placeholder="输入费率"
                  class="w-full text-center bg-transparent border border-zinc-800/80 hover:border-zinc-700 focus:border-zinc-500 rounded px-2 py-1 text-lg font-mono font-bold text-emerald-400 placeholder:text-zinc-600 placeholder:text-xs placeholder:font-normal tabular-nums focus:outline-none"
                />
              </div>
              <input
                v-model="card.structureText"
                type="text"
                placeholder="100% call"
                class="w-full text-center bg-transparent border border-transparent hover:border-zinc-800 focus:border-zinc-500 rounded px-1.5 py-0.5 text-xs text-zinc-300 focus:outline-none"
              />
              <input
                v-model="card.exerciseText"
                type="text"
                placeholder="最快行权：T+5"
                class="w-full text-center bg-transparent border border-transparent hover:border-zinc-800 focus:border-zinc-500 rounded px-1.5 py-0.5 text-[11px] text-zinc-500 focus:outline-none"
              />
            </div>
          </div>
          <div
            v-else
            class="py-8 text-center bg-[#09090b] rounded-md border border-zinc-800 text-xs text-zinc-500"
          >
            暂无报价项，可点击上方模板或「新增一项」
          </div>
        </div>

        <!-- Row 3: Editable Notes -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="text-xs font-medium text-zinc-400">底部说明（每行一条）</label>
            <button
              v-if="draft.notesManuallyEdited"
              type="button"
              @click="resetNotesToDefault"
              class="text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              恢复自动规则
            </button>
          </div>
          <textarea
            v-model="draft.notesText"
            @input="draft.notesManuallyEdited = true"
            rows="3"
            class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-3 py-2 text-xs text-zinc-300 leading-relaxed focus:outline-none resize-none transition-colors"
          ></textarea>
        </div>
      </div>

      <!-- Right: Live PNG Preview & Export (5 cols) -->
      <div class="lg:col-span-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-zinc-400">报价图实时预览</span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="handleDownloadPng"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 transition-colors"
            >
              <Download class="w-3.5 h-3.5" />
              <span>下载 PNG</span>
            </button>
            <button
              type="button"
              @click="handleCopyImage"
              class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors"
              :class="
                imageCopied
                  ? 'text-emerald-400 bg-emerald-950/60 border-emerald-900'
                  : 'text-zinc-950 bg-zinc-100 hover:bg-white border-zinc-100'
              "
            >
              <Check v-if="imageCopied" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ imageCopied ? "已复制图片" : "复制图片" }}</span>
            </button>
          </div>
        </div>

        <div class="linear-panel rounded-lg p-3 flex items-center justify-center bg-[#0c0c0e]">
          <img
            v-if="previewDataUrl"
            :src="previewDataUrl"
            alt="盘后报价图预览"
            class="w-full h-auto rounded-lg shadow-md select-none"
          />
        </div>
      </div>
    </div>
  </div>
</template>

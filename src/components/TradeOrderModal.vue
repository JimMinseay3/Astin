<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import {
  X,
  Copy,
  Check,
  ArrowUpRight,
  ArrowDownLeft,
  AlertCircle,
  FileCheck2,
  RotateCcw,
  Upload,
} from "lucide-vue-next";
import {
  buildTradeOrderFormFromInquiry,
  calculateExpiryDate,
  createEmptyTradeOrderForm,
  formatTradeOrderText,
  getMissingTradeOrderFields,
  type TradeOrderDirection,
  type TradeOrderForm,
} from "../utils/tradeOrder";
import { formatTenor, getBestQuoteItem } from "../utils/quoteSheetCanvas";
import {
  formatFullSecurityCode,
  getSecurityMarketInfo,
} from "../utils/securityCode";
import {
  findExactSecurityByCode,
  findExactSecurityByName,
  importTongHuaShunFile,
  searchSecurityDirectory,
  thsDirectoryCount,
  type SecurityDirectoryEntry,
} from "../utils/securityDirectory";
import { apiFetchSecurityPool } from "../utils/apiBridge";
import { useToast } from "../composables/useToast";

const props = defineProps<{
  open: boolean;
  initialDirection: TradeOrderDirection;
  record: any | null;
  inquiry: any | null;
  markup: number;
  tOneEnabled: boolean;
  historyRecords?: any[];
  token?: string;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const toast = useToast();
const form = reactive<TradeOrderForm>(createEmptyTradeOrderForm("open"));
const selectedInquiryIndex = ref<number>(0);
const copied = ref(false);
const importingThs = ref(false);
const thsFileInputRef = ref<HTMLInputElement | null>(null);

// Click-select presets
const tenorPresets = ["2W", "1M", "2M", "3M", "6M", "9M", "12M"];
const structurePresetRows = [
  ["100%call"],
  ["103%call", "105%call", "110%call"],
  ["80%call", "90%call", "95%call"],
  ["8080%call", "8090%call", "9070%call", "9080%call", "9090%call"],
];
const instructionPresets = ["市价", "限价", "均价"];
const exercisePresets = ["T + 5", "T + 1"];

// Bidirectional lookup dropdown state
const activeLookupField = ref<"name" | "code" | null>(null);
const lookupSuggestions = ref<SecurityDirectoryEntry[]>([]);
let remoteSearchTimer: ReturnType<typeof setTimeout> | null = null;
let remoteSearchSeq = 0;

// Prevent watcher from overwriting record's explicit refExpDate during initial load
let suppressAutoExpiry = false;

const inquiryOptions = computed(() => {
  const items = Array.isArray(props.record?.inquiryItems) ? props.record.inquiryItems : [];
  return items.map((inq: any, idx: number) => {
    const best = getBestQuoteItem(inq.quoteItems);
    const priceLabel =
      best && typeof best.price === "number"
        ? `${(best.price + props.markup).toFixed(2)}%`
        : "待报价";
    return {
      idx,
      raw: inq,
      label: `${inq.structureName} / ${formatTenor(inq.dateLimit)} (${priceLabel})`,
    };
  });
});

const applyRecordData = (direction: TradeOrderDirection, targetInquiry?: any) => {
  suppressAutoExpiry = true;
  const next = props.record
    ? buildTradeOrderFormFromInquiry({
        record: props.record,
        inquiry: targetInquiry ?? props.inquiry,
        direction,
        markup: props.markup,
        tOneEnabled: props.tOneEnabled,
      })
    : createEmptyTradeOrderForm(direction);
  Object.assign(form, next);
  if (!form.expiryDate && form.startDate && form.tenor) {
    form.expiryDate = calculateExpiryDate(form.startDate, form.tenor);
  }
  setTimeout(() => {
    suppressAutoExpiry = false;
  }, 0);
};

watch(
  () => [props.open, props.record, props.inquiry, props.initialDirection],
  ([isOpen]) => {
    if (!isOpen) {
      activeLookupField.value = null;
      lookupSuggestions.value = [];
      return;
    }
    copied.value = false;
    const items = Array.isArray(props.record?.inquiryItems) ? props.record.inquiryItems : [];
    if (props.inquiry && items.length > 0) {
      const idx = items.findIndex((i: any) => i === props.inquiry);
      selectedInquiryIndex.value = idx >= 0 ? idx : 0;
    } else {
      selectedInquiryIndex.value = 0;
    }
    applyRecordData(props.initialDirection, props.inquiry);
  },
  { immediate: true }
);

// Auto-calculate expiryDate when startDate or tenor changes
watch(
  () => [form.startDate, form.tenor],
  ([startDate, tenor]) => {
    if (suppressAutoExpiry) return;
    const computedExp = calculateExpiryDate(startDate, tenor);
    if (computedExp) {
      form.expiryDate = computedExp;
    }
  }
);

const handleSelectTenor = (tenor: string) => {
  form.tenor = tenor;
  const computedExp = calculateExpiryDate(form.startDate, tenor);
  if (computedExp) {
    form.expiryDate = computedExp;
  }
};

const handleSelectInquiryOption = (idx: number) => {
  selectedInquiryIndex.value = idx;
  const opt = inquiryOptions.value[idx];
  if (opt) {
    const prevInitialPrice = form.initialPrice;
    const prevOrderInstruction = form.orderInstruction;
    applyRecordData(form.direction, opt.raw);
    if (prevInitialPrice) form.initialPrice = prevInitialPrice;
    if (prevOrderInstruction) form.orderInstruction = prevOrderInstruction;
  }
};

const handleReset = () => {
  const opt = inquiryOptions.value[selectedInquiryIndex.value];
  applyRecordData(form.direction, opt?.raw);
};

// Bidirectional security lookup (local THS directory + history + optional online Adentrd fallback)
const runLookup = (field: "name" | "code", rawQuery: string) => {
  const q = rawQuery.trim();
  if (!q) {
    lookupSuggestions.value = [];
    return;
  }

  // 1. Immediate local search (THS directory + history records)
  const localMatches = searchSecurityDirectory(q, field, props.historyRecords, 12);
  lookupSuggestions.value = localMatches;

  // Auto-fill paired field on exact local match
  if (field === "code") {
    const exact = findExactSecurityByCode(q, props.historyRecords);
    if (exact) {
      form.securityName = exact.name;
    }
  } else {
    const exact = findExactSecurityByName(q, props.historyRecords);
    if (exact) {
      form.securityCode = exact.code;
    }
  }

  // 2. Debounced online fallback when local has few matches and token is available
  if (remoteSearchTimer) clearTimeout(remoteSearchTimer);
  if (localMatches.length < 5 && props.token && q.length >= 2) {
    const seq = ++remoteSearchSeq;
    remoteSearchTimer = setTimeout(async () => {
      try {
        const res: any = await apiFetchSecurityPool(q, props.token || "");
        if (seq !== remoteSearchSeq || activeLookupField.value !== field) return;
        const list = res?.success && res?.data?.success && Array.isArray(res.data.data)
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
        lookupSuggestions.value = Array.from(merged.values()).slice(0, 12);
      } catch {
        // Silent fallback
      }
    }, 260);
  }
};

const handleNameInput = () => {
  activeLookupField.value = "name";
  runLookup("name", form.securityName);
};

const handleCodeInput = () => {
  activeLookupField.value = "code";
  runLookup("code", form.securityCode);
};

const handleSelectSuggestion = (entry: SecurityDirectoryEntry) => {
  form.securityCode = entry.code;
  form.securityName = entry.name;
  activeLookupField.value = null;
  lookupSuggestions.value = [];
};

const handleFieldBlur = (field: "name" | "code") => {
  setTimeout(() => {
    if (activeLookupField.value === field) {
      activeLookupField.value = null;
    }
    if (field === "code" && form.securityCode.trim()) {
      form.securityCode = formatFullSecurityCode(form.securityCode);
      const exact = findExactSecurityByCode(form.securityCode, props.historyRecords);
      if (exact && !form.securityName.trim()) {
        form.securityName = exact.name;
      }
    } else if (field === "name" && form.securityName.trim()) {
      const exact = findExactSecurityByName(form.securityName, props.historyRecords);
      if (exact && !form.securityCode.trim()) {
        form.securityCode = exact.code;
      }
    }
  }, 160);
};

// TongHuaShun file import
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

const generatedText = computed(() => formatTradeOrderText(form));
const missingFields = computed(() => getMissingTradeOrderFields(form));
const securityMarketInfo = computed(() => getSecurityMarketInfo(form.securityCode));

const handleCopyText = async () => {
  try {
    await navigator.clipboard.writeText(generatedText.value);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch (err) {
    console.error("Copy trade order failed:", err);
  }
};
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-backdrop">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        @click.self="emit('close')"
      >
        <div
          class="modal-shell w-full max-w-5xl linear-panel rounded-lg overflow-hidden text-zinc-200 max-h-[92vh] flex flex-col"
        >
          <!-- Header -->
          <div
            class="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3 bg-[#0c0c0e] shrink-0"
          >
            <div class="flex items-center gap-2.5">
              <ArrowUpRight v-if="form.direction === 'open'" class="w-4 h-4 text-zinc-300" />
              <ArrowDownLeft v-else class="w-4 h-4 text-zinc-300" />
              <h3 class="text-sm font-semibold text-zinc-100">开仓 / 平仓交易指令生成</h3>
            </div>

            <div class="flex items-center gap-2">
              <!-- TongHuaShun Import Button -->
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
                title="导入同花顺导出的股票/ETF代码名称表 (.xlsx/.xls/.csv/.txt)"
              >
                <Upload class="w-3.5 h-3.5 text-zinc-400" />
                <span>{{ importingThs ? '导入中...' : '导入同花顺数据' }}</span>
                <span
                  v-if="thsDirectoryCount > 0"
                  class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/80 tabular-nums"
                >
                  {{ thsDirectoryCount }}
                </span>
              </button>

              <!-- Direction Switch -->
              <div class="flex items-center bg-[#09090b] p-0.5 rounded-md border border-zinc-800">
                <button
                  type="button"
                  @click="form.direction = 'open'"
                  class="px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1"
                  :class="
                    form.direction === 'open'
                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  "
                >
                  <ArrowUpRight class="w-3.5 h-3.5" />
                  <span>开仓指令</span>
                </button>
                <button
                  type="button"
                  @click="form.direction = 'close'"
                  class="px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1"
                  :class="
                    form.direction === 'close'
                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  "
                >
                  <ArrowDownLeft class="w-3.5 h-3.5" />
                  <span>平仓指令</span>
                </button>
              </div>

              <button
                type="button"
                @click="emit('close')"
                class="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <X class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- Body -->
          <div class="p-5 overflow-y-auto custom-scrollbar grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Left Form (7 cols) -->
            <div class="lg:col-span-7 space-y-4">
              <!-- Quote Item Switcher -->
              <div
                v-if="inquiryOptions.length > 1"
                class="p-2.5 rounded-md bg-[#0c0c0e] border border-zinc-800 flex items-center justify-between gap-3"
              >
                <span class="text-xs font-medium text-zinc-400 shrink-0">切换报价项：</span>
                <select
                  :value="selectedInquiryIndex"
                  @change="handleSelectInquiryOption(Number(($event.target as HTMLSelectElement).value))"
                  class="flex-1 bg-[#09090b] border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                >
                  <option v-for="opt in inquiryOptions" :key="opt.idx" :value="opt.idx">
                    {{ opt.label }}
                  </option>
                </select>
              </div>

              <!-- Row 1: 标的名称 & 标的代码 (Bidirectional Search) -->
              <div class="grid grid-cols-2 gap-3.5">
                <!-- 标的名称 -->
                <div class="space-y-1 relative">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>标的名称</span>
                    <span v-if="!form.securityName.trim()" class="text-[10px] text-amber-400">待填写</span>
                  </label>
                  <input
                    v-model="form.securityName"
                    @input="handleNameInput"
                    @focus="handleNameInput"
                    @blur="handleFieldBlur('name')"
                    type="text"
                    placeholder="输入名称检索，如：法狮龙"
                    class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    :class="!form.securityName.trim() ? 'border-amber-700' : 'border-zinc-800'"
                  />
                  <!-- Name Suggestions Dropdown -->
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
                <div class="space-y-1 relative">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>标的代码</span>
                    <span v-if="!form.securityCode.trim()" class="text-[10px] text-amber-400">待填写</span>
                    <span
                      v-else-if="securityMarketInfo.marketLabel"
                      class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800"
                    >
                      {{ securityMarketInfo.marketLabel }}
                    </span>
                  </label>
                  <input
                    v-model="form.securityCode"
                    @input="handleCodeInput"
                    @focus="handleCodeInput"
                    @blur="handleFieldBlur('code')"
                    type="text"
                    placeholder="输入代码检索，如：605318"
                    class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    :class="!form.securityCode.trim() ? 'border-amber-700' : 'border-zinc-800'"
                  />
                  <!-- Code Suggestions Dropdown -->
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
              </div>

              <!-- Row 2: 期限 (Click-Select + Custom) -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <label class="text-[11px] font-medium text-zinc-400">期限</label>
                  <span v-if="!form.tenor.trim()" class="text-[10px] text-amber-400">待选择</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    v-for="t in tenorPresets"
                    :key="t"
                    type="button"
                    @click="handleSelectTenor(t)"
                    class="px-3 py-1.5 rounded-md text-xs font-mono border transition-colors"
                    :class="
                      form.tenor.trim().toUpperCase() === t
                        ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                    "
                  >
                    {{ t }}
                  </button>
                  <input
                    v-model="form.tenor"
                    type="text"
                    placeholder="自定义"
                    class="w-20 bg-[#09090b] border border-zinc-800 rounded-md px-2.5 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <!-- Row 3: 结构 / 期权类型 (Click-Select + Custom) -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <label class="text-[11px] font-medium text-zinc-400">结构（期权类型）</label>
                  <div class="flex items-center gap-2">
                    <span v-if="!form.optionType.trim()" class="text-[10px] text-amber-400">待选择</span>
                    <input
                      v-model="form.optionType"
                      type="text"
                      placeholder="自定义结构"
                      class="w-28 bg-[#09090b] border border-zinc-800 rounded px-2 py-0.5 text-[11px] font-mono text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                    />
                  </div>
                </div>
                <div class="space-y-1.5">
                  <div
                    v-for="(row, rIdx) in structurePresetRows"
                    :key="rIdx"
                    class="flex flex-wrap gap-1.5"
                  >
                    <button
                      v-for="st in row"
                      :key="st"
                      type="button"
                      @click="form.optionType = st"
                      class="px-2.5 py-1.5 rounded-md text-xs font-mono border transition-colors"
                      :class="
                        form.optionType.trim().toLowerCase() === st.toLowerCase()
                          ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                          : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                      "
                    >
                      {{ st }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Row 4: 建仓/平仓指令 (Click-Select + Editable) -->
              <div class="space-y-1.5">
                <label class="text-[11px] font-medium text-zinc-400 block">
                  {{ form.direction === 'open' ? '开仓指令' : '平仓指令' }}
                </label>
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    v-for="preset in instructionPresets"
                    :key="preset"
                    type="button"
                    @click="form.orderInstruction = preset"
                    class="px-3.5 py-1.5 rounded-md text-xs font-medium border transition-colors"
                    :class="
                      form.orderInstruction.trim() === preset
                        ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                    "
                  >
                    {{ preset }}
                  </button>
                  <input
                    v-model="form.orderInstruction"
                    type="text"
                    placeholder="如：限价 118.50"
                    class="flex-1 min-w-[140px] bg-[#09090b] border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <!-- Row 5: 名义本金规模 & 期权费率 -->
              <div class="grid grid-cols-2 gap-3.5">
                <!-- 名义本金规模 -->
                <div class="space-y-1">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>名义本金规模（万）</span>
                    <span v-if="!form.notionalScale.trim()" class="text-[10px] text-amber-400">待填写</span>
                  </label>
                  <div class="relative">
                    <input
                      v-model="form.notionalScale"
                      type="text"
                      placeholder="如：100"
                      class="w-full bg-[#09090b] border rounded-md pl-3 pr-8 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                      :class="!form.notionalScale.trim() ? 'border-amber-700' : 'border-zinc-800'"
                    />
                    <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500 pointer-events-none">万</span>
                  </div>
                </div>

                <!-- 期权费率 -->
                <div class="space-y-1">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>期权费率（%）</span>
                    <span v-if="!form.feeRate.trim()" class="text-[10px] text-amber-400">待填写</span>
                  </label>
                  <div class="relative">
                    <input
                      v-model="form.feeRate"
                      type="text"
                      placeholder="如：13.13"
                      class="w-full bg-[#09090b] border rounded-md pl-3 pr-8 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                      :class="!form.feeRate.trim() ? 'border-amber-700' : 'border-zinc-800'"
                    />
                    <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500 font-mono pointer-events-none">%</span>
                  </div>
                </div>
              </div>

              <!-- Row 6: 起始日 & 到期日(开仓) / 期初价(平仓) -->
              <div class="grid grid-cols-2 gap-3.5">
                <!-- 起始日 -->
                <div class="space-y-1">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>起始日 (YYYYMMDD)</span>
                    <span v-if="!form.startDate.trim()" class="text-[10px] text-amber-400">待填写</span>
                  </label>
                  <input
                    v-model="form.startDate"
                    type="text"
                    placeholder="如：20261207"
                    class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    :class="!form.startDate.trim() ? 'border-amber-700' : 'border-zinc-800'"
                  />
                </div>

                <!-- 开仓专属：到期日 -->
                <div v-if="form.direction === 'open'" class="space-y-1">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>到期日 (YYYYMMDD)</span>
                    <span v-if="!form.expiryDate.trim()" class="text-[10px] text-amber-400">选期限自动生成</span>
                  </label>
                  <input
                    v-model="form.expiryDate"
                    type="text"
                    placeholder="自动生成，可手动修改"
                    class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    :class="!form.expiryDate.trim() ? 'border-amber-700' : 'border-zinc-800'"
                  />
                </div>

                <!-- 平仓专属：期初价 -->
                <div v-else class="space-y-1">
                  <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                    <span>期初价</span>
                    <span v-if="!form.initialPrice.trim()" class="text-[10px] text-amber-400">需人工输入</span>
                  </label>
                  <input
                    v-model="form.initialPrice"
                    type="text"
                    placeholder="如：117.40"
                    class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    :class="!form.initialPrice.trim() ? 'border-amber-600' : 'border-zinc-800'"
                  />
                </div>
              </div>

              <!-- Row 7: 最快行权日 (开仓专属) -->
              <div v-if="form.direction === 'open'" class="space-y-1.5">
                <label class="text-[11px] font-medium text-zinc-400 block">最快行权日</label>
                <div class="flex items-center gap-1.5">
                  <button
                    v-for="ex in exercisePresets"
                    :key="ex"
                    type="button"
                    @click="form.fastestExercise = ex"
                    class="px-3.5 py-1.5 rounded-md text-xs font-mono border transition-colors"
                    :class="
                      form.fastestExercise.trim() === ex
                        ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                    "
                  >
                    {{ ex }}
                  </button>
                  <input
                    v-model="form.fastestExercise"
                    type="text"
                    placeholder="T + 5"
                    class="flex-1 bg-[#09090b] border border-zinc-800 rounded-md px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>
            </div>

            <!-- Right Preview (5 cols) -->
            <div class="lg:col-span-5 flex flex-col space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                  <FileCheck2 class="w-4 h-4 text-zinc-500" />
                  <span>实时指令预览</span>
                </div>
                <button
                  type="button"
                  @click="handleReset"
                  class="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  <RotateCcw class="w-3 h-3" />
                  <span>重置</span>
                </button>
              </div>

              <div
                class="flex-1 bg-[#09090b] border border-zinc-800 rounded-md p-4 font-mono text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap"
              >{{ generatedText }}</div>

              <!-- Missing fields notice -->
              <div
                v-if="missingFields.length > 0"
                class="px-3 py-2 rounded-md bg-amber-950/40 border border-amber-900 text-amber-400 text-xs flex items-start gap-2"
              >
                <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
                <span>尚未填写：{{ missingFields.join("、") }}</span>
              </div>

              <button
                type="button"
                @click="handleCopyText"
                class="w-full py-2.5 rounded-md font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                :class="
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-100 hover:bg-white text-zinc-950'
                "
              >
                <Check v-if="copied" class="w-4 h-4" />
                <Copy v-else class="w-4 h-4" />
                <span>{{ copied ? '已复制指令到剪贴板' : `复制${form.direction === 'open' ? '开仓' : '平仓'}指令` }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

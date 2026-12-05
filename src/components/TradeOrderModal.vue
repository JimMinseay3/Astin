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
} from "lucide-vue-next";
import {
  buildTradeOrderFormFromInquiry,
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

const props = defineProps<{
  open: boolean;
  initialDirection: TradeOrderDirection;
  record: any | null;
  inquiry: any | null;
  markup: number;
  tOneEnabled: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const form = reactive<TradeOrderForm>(createEmptyTradeOrderForm("open"));
const selectedInquiryIndex = ref<number>(0);
const copied = ref(false);

const instructionPresets = ["市价", "限价", "均价"];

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
};

watch(
  () => [props.open, props.record, props.inquiry, props.initialDirection],
  ([isOpen]) => {
    if (!isOpen) return;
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

const generatedText = computed(() => formatTradeOrderText(form));
const missingFields = computed(() => getMissingTradeOrderFields(form));
const securityMarketInfo = computed(() => getSecurityMarketInfo(form.securityCode));

const handleSecurityCodeBlur = () => {
  if (form.securityCode.trim()) {
    form.securityCode = formatFullSecurityCode(form.securityCode);
  }
};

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
          class="modal-shell w-full max-w-4xl linear-panel rounded-lg overflow-hidden text-zinc-200 max-h-[90vh] flex flex-col"
        >
        <!-- Header -->
        <div
          class="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between bg-[#0c0c0e] shrink-0"
        >
          <div class="flex items-center gap-2.5">
            <ArrowUpRight v-if="form.direction === 'open'" class="w-4 h-4 text-zinc-300" />
            <ArrowDownLeft v-else class="w-4 h-4 text-zinc-300" />
            <h3 class="text-sm font-semibold text-zinc-100">开仓 / 平仓交易指令生成</h3>
          </div>

          <div class="flex items-center gap-2.5">
            <!-- Direction Switch -->
            <div class="flex items-center bg-[#09090b] p-0.5 rounded-md border border-zinc-800">
              <button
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

            <div class="grid grid-cols-2 gap-3.5">
              <!-- 标的名称 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>标的名称</span>
                  <span v-if="!form.securityName.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.securityName"
                  type="text"
                  placeholder="如：法狮龙"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.securityName.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 标的代码 -->
              <div class="space-y-1">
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
                  @blur="handleSecurityCodeBlur"
                  type="text"
                  placeholder="如：605318.SH"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.securityCode.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 期限 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>期限</span>
                  <span v-if="!form.tenor.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.tenor"
                  type="text"
                  placeholder="如：2M / 3M"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.tenor.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 期权类型 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>期权类型</span>
                  <span v-if="!form.optionType.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.optionType"
                  type="text"
                  placeholder="如：100%call"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.optionType.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 期权费率 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>期权费率</span>
                  <span v-if="!form.feeRate.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.feeRate"
                  type="text"
                  placeholder="如：13.13%"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.feeRate.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 名义本金规模 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>名义本金规模</span>
                  <span v-if="!form.notionalScale.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.notionalScale"
                  type="text"
                  placeholder="如：100万"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.notionalScale.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 起始日 -->
              <div class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>起始日 (YYYYMMDD)</span>
                  <span v-if="!form.startDate.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.startDate"
                  type="text"
                  placeholder="如：20261202"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.startDate.trim() ? 'border-amber-700' : 'border-zinc-800'"
                />
              </div>

              <!-- 开仓专属：到期日 -->
              <div v-if="form.direction === 'open'" class="space-y-1">
                <label class="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                  <span>到期日 (YYYYMMDD)</span>
                  <span v-if="!form.expiryDate.trim()" class="text-[10px] text-amber-400">待填写</span>
                </label>
                <input
                  v-model="form.expiryDate"
                  type="text"
                  placeholder="如：20270202"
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
                  placeholder="请输入期初价，如：117.40"
                  class="w-full bg-[#09090b] border rounded-md px-3 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  :class="!form.initialPrice.trim() ? 'border-amber-600' : 'border-zinc-800'"
                />
              </div>
            </div>

            <!-- 开仓专属：最快行权日 -->
            <div v-if="form.direction === 'open'" class="space-y-1.5">
              <label class="text-[11px] font-medium text-zinc-400 block">最快行权日</label>
              <div class="flex items-center gap-2">
                <input
                  v-model="form.fastestExercise"
                  type="text"
                  placeholder="T + 5"
                  class="flex-1 bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
                <button
                  type="button"
                  @click="form.fastestExercise = 'T + 1'"
                  class="px-3 py-2 rounded-md text-xs font-mono border transition-colors"
                  :class="
                    form.fastestExercise.trim() === 'T + 1'
                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                      : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                  "
                >
                  T + 1
                </button>
                <button
                  type="button"
                  @click="form.fastestExercise = 'T + 5'"
                  class="px-3 py-2 rounded-md text-xs font-mono border transition-colors"
                  :class="
                    form.fastestExercise.trim() === 'T + 5'
                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                      : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                  "
                >
                  T + 5
                </button>
              </div>
            </div>

            <!-- 开仓指令 / 平仓指令 -->
            <div class="space-y-1.5">
              <label class="text-[11px] font-medium text-zinc-400 block">
                {{ form.direction === 'open' ? '开仓指令' : '平仓指令' }}
              </label>
              <input
                v-model="form.orderInstruction"
                type="text"
                placeholder="如：市价 / 限价 118.50"
                class="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
              <div class="flex flex-wrap gap-1.5 pt-1">
                <button
                  v-for="preset in instructionPresets"
                  :key="preset"
                  type="button"
                  @click="form.orderInstruction = preset"
                  class="px-3 py-1 rounded-md text-xs font-medium border transition-colors"
                  :class="
                    form.orderInstruction === preset
                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                      : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                  "
                >
                  {{ preset }}
                </button>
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

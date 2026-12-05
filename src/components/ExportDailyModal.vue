<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  X,
  Check,
  AlertCircle,
} from "lucide-vue-next";
import {
  buildDailyExportDataset,
  exportDailyInquiryCsv,
  exportDailyInquiryExcel,
  getAvailableDates,
  getTodayDateStr,
} from "../utils/exportDailyInquiry";
import type { EtfLimitTier } from "../utils/securityCode";

const props = defineProps<{
  open: boolean;
  records: any[];
  getRowId: (item: any, index: number) => string;
  getMarkup: (rowId: string) => number;
  getTOneEnabled: (rowId: string) => boolean;
  getEtfLimitOverride?: (rowId: string) => EtfLimitTier | null;
  getPriceInfo?: (item: any, rowId: string) => { refPrice: number | null; currentPrice: number | null };
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const selectedDate = ref<string>(getTodayDateStr());
const exportScope = ref<"date" | "all">("date");
const includeMarkup = ref(true);
const feedbackMsg = ref("");
const errorMsg = ref("");

const availableDates = computed(() => getAvailableDates(props.records));

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      feedbackMsg.value = "";
      errorMsg.value = "";
      const today = getTodayDateStr();
      const hasToday = availableDates.value.some((d) => d.date === today);
      if (hasToday) {
        selectedDate.value = today;
        exportScope.value = "date";
      } else if (availableDates.value.length > 0) {
        selectedDate.value = availableDates.value[0].date;
        exportScope.value = "date";
      } else {
        selectedDate.value = today;
        exportScope.value = "date";
      }
    }
  }
);

const effectiveDateKey = computed(() =>
  exportScope.value === "all" ? "ALL" : selectedDate.value
);

const previewStats = computed(() => {
  const { matchedRecords, detailRows } = buildDailyExportDataset(
    props.records,
    effectiveDateKey.value,
    {
      getRowId: props.getRowId,
      getMarkup: props.getMarkup,
      getTOneEnabled: props.getTOneEnabled,
      getEtfLimitOverride: props.getEtfLimitOverride,
      getPriceInfo: props.getPriceInfo,
      includeMarkup: includeMarkup.value,
    }
  );
  return {
    recordCount: matchedRecords.length,
    rowCount: detailRows.length,
  };
});

const handleExportExcel = () => {
  errorMsg.value = "";
  feedbackMsg.value = "";
  try {
    const res = exportDailyInquiryExcel(props.records, effectiveDateKey.value, {
      getRowId: props.getRowId,
      getMarkup: props.getMarkup,
      getTOneEnabled: props.getTOneEnabled,
      getEtfLimitOverride: props.getEtfLimitOverride,
      getPriceInfo: props.getPriceInfo,
      includeMarkup: includeMarkup.value,
    });
    feedbackMsg.value = `已导出 ${res.fileName}（共 ${res.recordCount} 笔询价 / ${res.rowCount} 条明细）`;
  } catch (err: any) {
    errorMsg.value = err?.message || "导出 Excel 失败";
  }
};

const handleExportCsv = () => {
  errorMsg.value = "";
  feedbackMsg.value = "";
  try {
    const res = exportDailyInquiryCsv(props.records, effectiveDateKey.value, {
      getRowId: props.getRowId,
      getMarkup: props.getMarkup,
      getTOneEnabled: props.getTOneEnabled,
      getEtfLimitOverride: props.getEtfLimitOverride,
      getPriceInfo: props.getPriceInfo,
      includeMarkup: includeMarkup.value,
    });
    feedbackMsg.value = `已导出 ${res.fileName}（共 ${res.recordCount} 笔询价 / ${res.rowCount} 条明细）`;
  } catch (err: any) {
    errorMsg.value = err?.message || "导出 CSV 失败";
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
          class="modal-shell w-full max-w-lg linear-panel rounded-lg overflow-hidden text-zinc-200"
        >
        <!-- Header -->
        <div
          class="px-5 py-4 border-b border-zinc-800 flex items-center justify-between bg-[#0c0c0e]"
        >
          <div class="flex items-center gap-2.5">
            <FileSpreadsheet class="w-4 h-4 text-zinc-400" />
            <h3 class="text-sm font-semibold text-zinc-100">导出每日询价记录</h3>
          </div>
          <button
            @click="emit('close')"
            class="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Body -->
        <div class="p-5 space-y-5">
          <!-- Scope Toggle -->
          <div class="space-y-2">
            <label class="text-xs font-medium text-zinc-400 block">
              导出范围
            </label>
            <div class="grid grid-cols-2 gap-2">
              <button
                @click="exportScope = 'date'"
                class="py-2 px-3 rounded-md border text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                :class="
                  exportScope === 'date'
                    ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                    : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                "
              >
                <Calendar class="w-3.5 h-3.5" />
                <span>按指定日期</span>
              </button>
              <button
                @click="exportScope = 'all'"
                class="py-2 px-3 rounded-md border text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                :class="
                  exportScope === 'all'
                    ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                    : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                "
              >
                <FileSpreadsheet class="w-3.5 h-3.5" />
                <span>全部已加载记录</span>
              </button>
            </div>
          </div>

          <!-- Date Picker + Quick Available Dates -->
          <div v-if="exportScope === 'date'" class="space-y-3">
            <div class="space-y-2">
              <label class="text-xs font-medium text-zinc-400 block">
                选择询价日期
              </label>
              <input
                v-model="selectedDate"
                type="date"
                class="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2 text-sm text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div v-if="availableDates.length > 0" class="flex flex-wrap gap-1.5">
              <button
                v-for="d in availableDates.slice(0, 6)"
                :key="d.date"
                @click="selectedDate = d.date"
                class="px-2.5 py-1 rounded-md text-xs font-mono border transition-colors"
                :class="
                  selectedDate === d.date
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold'
                    : 'bg-[#09090b] text-zinc-400 border-zinc-800 hover:border-zinc-600 hover:text-zinc-200'
                "
              >
                {{ d.date }} ({{ d.count }}笔)
              </button>
            </div>
          </div>

          <!-- Include Markup Option -->
          <label
            class="flex items-center justify-between px-3.5 py-2.5 rounded-md bg-[#09090b] border border-zinc-800 cursor-pointer"
          >
            <div class="text-xs font-medium text-zinc-200">同步计算当前加价设置</div>
            <input
              v-model="includeMarkup"
              type="checkbox"
              class="w-4 h-4 accent-zinc-100 rounded cursor-pointer"
            />
          </label>

          <!-- Preview Summary Box -->
          <div
            class="flex items-center justify-between px-3.5 py-2.5 rounded-md bg-[#0c0c0e] border border-zinc-800 text-xs"
          >
            <span class="text-zinc-400">预计导出数据量</span>
            <div class="flex items-center gap-3 font-mono font-medium tabular-nums">
              <span class="text-zinc-200">{{ previewStats.recordCount }} 笔询价单</span>
              <span class="text-zinc-700">|</span>
              <span class="text-emerald-400">{{ previewStats.rowCount }} 条报价明细</span>
            </div>
          </div>

          <!-- Messages -->
          <div
            v-if="errorMsg"
            class="px-3.5 py-2.5 rounded-md bg-red-950/50 border border-red-900 text-red-400 text-xs flex items-center gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>
          <div
            v-if="feedbackMsg"
            class="px-3.5 py-2.5 rounded-md bg-emerald-950/50 border border-emerald-900 text-emerald-400 text-xs flex items-center gap-2"
          >
            <Check class="w-4 h-4 shrink-0" />
            <span>{{ feedbackMsg }}</span>
          </div>
        </div>

        <!-- Footer -->
        <div
          class="px-5 py-3.5 bg-[#0c0c0e] border-t border-zinc-800 flex items-center justify-end gap-2.5"
        >
          <button
            @click="handleExportCsv"
            :disabled="previewStats.rowCount === 0"
            class="px-3.5 py-2 rounded-md bg-transparent hover:bg-zinc-900 disabled:opacity-35 border border-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <FileText class="w-3.5 h-3.5" />
            <span>导出 CSV</span>
          </button>
          <button
            @click="handleExportExcel"
            :disabled="previewStats.rowCount === 0"
            class="px-4 py-2 rounded-md bg-zinc-100 hover:bg-white disabled:opacity-35 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Download class="w-3.5 h-3.5" />
            <span>导出 Excel (.xlsx)</span>
          </button>
        </div>
      </div>
      </div>
    </Transition>
  </Teleport>
</template>

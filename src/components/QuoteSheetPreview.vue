<script setup lang="ts">
import { computed, ref } from "vue";
import { Image as ImageIcon, Check, Copy } from "lucide-vue-next";
import {
  buildQuoteSheetData,
  copyQuoteSheetImage,
} from "../utils/quoteSheetCanvas";
import type { EtfLimitTier } from "../utils/securityCode";

const props = defineProps<{
  item: any;
  markup: number;
  tOneEnabled: boolean;
  dividendAdjust: boolean;
  etfLimitOverride?: EtfLimitTier | null;
  refPrice?: number | null;
  currentPrice?: number | null;
}>();

const sheetData = computed(() =>
  buildQuoteSheetData(props.item, {
    markup: props.markup,
    tOneEnabled: props.tOneEnabled,
    dividendAdjust: props.dividendAdjust,
    etfLimitOverride: props.etfLimitOverride,
    refPrice: props.refPrice,
    currentPrice: props.currentPrice,
  })
);

const imageCopied = ref(false);
const actionError = ref("");

const handleCopyImage = async () => {
  actionError.value = "";
  try {
    await copyQuoteSheetImage(sheetData.value);
    imageCopied.value = true;
    setTimeout(() => {
      imageCopied.value = false;
    }, 2000);
  } catch (err: any) {
    actionError.value = err?.message || "复制图片失败";
    setTimeout(() => {
      actionError.value = "";
    }, 3500);
  }
};
</script>

<template>
  <div class="space-y-3">
    <!-- Action bar -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 text-xs text-zinc-400">
        <ImageIcon class="w-3.5 h-3.5 text-zinc-500" />
        <span>实时报价单预览</span>
      </div>
      <div class="flex items-center gap-2">
        <slot name="before-copy"></slot>
        <button
          @click.stop="handleCopyImage"
          class="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors border"
          :class="
            imageCopied
              ? 'text-emerald-400 bg-emerald-950/60 border-emerald-900'
              : 'text-zinc-950 bg-zinc-100 hover:bg-white border-zinc-100 font-semibold'
          "
        >
          <Check v-if="imageCopied" class="w-3.5 h-3.5" />
          <Copy v-else class="w-3.5 h-3.5" />
          <span>{{ imageCopied ? "已复制图片" : "复制图片" }}</span>
        </button>
      </div>
    </div>

    <p v-if="actionError" class="text-[11px] text-amber-400">
      {{ actionError }}
    </p>

    <!-- Visual Quote Sheet Card (mirrors Canvas PNG export) -->
    <div
      class="quote-sheet-card bg-white rounded-xl overflow-hidden border border-slate-200 text-slate-900 select-none relative"
    >
      <!-- Top accent bar -->
      <div class="h-1.5 bg-gradient-to-r from-blue-700 to-sky-500"></div>

      <div class="p-6 space-y-5">
        <!-- Header -->
        <div
          class="flex flex-wrap items-baseline justify-between gap-2 pb-3.5 border-b border-slate-200"
        >
          <div class="flex items-baseline gap-2.5">
            <span class="text-lg font-bold tracking-tight text-slate-900">
              {{ sheetData.securityName }}
            </span>
            <span class="text-lg font-bold font-mono text-slate-900">
              {{ sheetData.fullCode }}
            </span>
          </div>
          <span class="text-xs font-medium text-slate-500 tabular-nums">
            报价时间：{{ sheetData.quoteDate }}
          </span>
        </div>

        <!-- 3-Column Quote Grid -->
        <div
          v-if="sheetData.cards.length > 0"
          class="grid grid-cols-3 gap-3.5"
        >
          <div
            v-for="(card, idx) in sheetData.cards"
            :key="idx"
            class="bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-3.5 flex flex-col items-center text-center"
          >
            <span
              class="inline-block px-3.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-bold mb-2.5"
            >
              {{ card.tenor }}
            </span>
            <span class="text-xl font-extrabold text-slate-900 tabular-nums leading-tight mb-1.5">
              {{ card.rateText }}
            </span>
            <span class="text-xs font-semibold text-slate-700 mb-1">
              {{ card.structureText }}
            </span>
            <span class="text-[11px] text-slate-500">
              {{ card.exerciseText }}
            </span>
          </div>
        </div>
        <div
          v-else
          class="py-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-400"
        >
          暂无有效报价项
        </div>

        <!-- Footer Notes -->
        <div
          class="bg-slate-50 border border-slate-200/90 rounded-xl px-4 py-3 space-y-1 text-xs text-slate-600 font-medium"
        >
          <div v-for="(note, nIdx) in sheetData.notes" :key="nIdx">
            {{ note }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

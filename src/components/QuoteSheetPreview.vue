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

    <!-- Visual Quote Sheet Card (1:1 synced with #203764 / #DDEBF7 Canvas PNG export) -->
    <div
      class="quote-sheet-card bg-white overflow-hidden border border-[#1a2a47] select-none relative"
    >
      <!-- Full-width Navy Header (#203764) -->
      <div class="bg-[#203764] text-white px-4 py-3 flex flex-wrap items-baseline justify-between gap-2">
        <div class="flex items-baseline gap-2">
          <span class="text-lg font-bold tracking-tight">
            {{ sheetData.securityName }}
          </span>
          <span class="text-lg font-bold font-mono">
            {{ sheetData.fullCode }}
          </span>
        </div>
        <span class="text-xs font-semibold tabular-nums">
          报价时间：{{ sheetData.quoteDate }}
        </span>
      </div>

      <!-- 3-Column Quote Grid with White Gaps -->
      <div class="py-4 bg-white">
        <div
          v-if="sheetData.cards.length > 0"
          class="grid grid-cols-3 gap-4"
        >
          <div
            v-for="(card, idx) in sheetData.cards"
            :key="idx"
            class="flex flex-col overflow-hidden"
          >
            <!-- Card Tenor Header (#203764) -->
            <div class="bg-[#203764] text-white text-center py-2 text-base font-bold tracking-wide">
              {{ card.tenor }}
            </div>
            <!-- Card Body (#DDEBF7) -->
            <div class="bg-[#DDEBF7] px-2 py-4 flex flex-col items-center text-center">
              <span class="text-2xl font-extrabold text-[#161616] tabular-nums leading-tight mb-3">
                {{ card.rateText }}
              </span>
              <span class="text-xs font-bold text-[#333333] mb-1">
                {{ card.structureText }}
              </span>
              <span class="text-xs font-semibold text-[#333333]">
                {{ card.exerciseText }}
              </span>
            </div>
          </div>
        </div>
        <div
          v-else
          class="py-8 text-center bg-[#DDEBF7] text-xs font-semibold text-[#333333]"
        >
          暂无有效报价项
        </div>
      </div>

      <!-- Footer Notes (#DDEBF7) -->
      <div class="bg-[#DDEBF7] px-4 py-3.5 space-y-2 text-xs text-[#161616] font-bold">
        <div v-for="(note, nIdx) in sheetData.notes" :key="nIdx">
          {{ note }}
        </div>
      </div>
    </div>
  </div>
</template>

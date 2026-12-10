<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { FileEdit, Check, Copy, RotateCcw, Plus, X } from "lucide-vue-next";
import {
  buildQuoteSheetData,
  copyQuoteSheetImage,
  type QuoteSheetCard,
  type QuoteSheetData,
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

const emit = defineEmits<{
  (e: "update:tOneEnabled", value: boolean): void;
}>();

const computedSheetData = computed(() =>
  buildQuoteSheetData(props.item, {
    markup: props.markup,
    tOneEnabled: props.tOneEnabled,
    dividendAdjust: props.dividendAdjust,
    etfLimitOverride: props.etfLimitOverride,
    refPrice: props.refPrice,
    currentPrice: props.currentPrice,
  })
);

const editForm = reactive<{
  securityName: string;
  fullCode: string;
  quoteDate: string;
  cards: QuoteSheetCard[];
  notesText: string;
}>({
  securityName: "",
  fullCode: "",
  quoteDate: "",
  cards: [],
  notesText: "",
});

const isDirty = ref(false);
const isEditing = ref(false);
const lastSyncedSignature = ref("");

const recordKey = computed(() =>
  String(props.item?.optInquiryBuyerId ?? props.item?.securityCode ?? "")
);

const sourceSignature = computed(() => {
  const src = computedSheetData.value;
  return JSON.stringify({
    securityName: src.securityName,
    fullCode: src.fullCode,
    quoteDate: src.quoteDate,
    cards: src.cards,
    notes: src.notes,
  });
});

const syncFromSource = () => {
  const src = computedSheetData.value;
  editForm.securityName = src.securityName;
  editForm.fullCode = src.fullCode;
  editForm.quoteDate = src.quoteDate;
  editForm.cards = src.cards.map((c) => ({ ...c }));
  editForm.notesText = src.notes.join("\n");
  isDirty.value = false;
  lastSyncedSignature.value = sourceSignature.value;
};

// 仅在切换标的，或用户未处于编辑/未手动修改状态且源数据确实变化时才同步，避免 Auto Sync 覆盖用户输入
watch(
  [recordKey, sourceSignature],
  ([newKey, newSig], [oldKey]) => {
    if (newKey !== oldKey) {
      syncFromSource();
      return;
    }
    if (!isDirty.value && !isEditing.value && newSig !== lastSyncedSignature.value) {
      syncFromSource();
    }
  },
  { immediate: true }
);

// 切换 T+1 / T+5 时，仅批量更新所有报价项的最快行权文案，保留用户其他手动编辑
watch(
  () => props.tOneEnabled,
  (isTOne) => {
    const targetText = isTOne ? "最快行权：T+1" : "最快行权：T+5";
    for (const card of editForm.cards) {
      card.exerciseText = targetText;
    }
  }
);

const setExerciseMode = (isTOne: boolean) => {
  if (props.tOneEnabled !== isTOne) {
    emit("update:tOneEnabled", isTOne);
  }
  const targetText = isTOne ? "最快行权：T+1" : "最快行权：T+5";
  for (const card of editForm.cards) {
    card.exerciseText = targetText;
  }
};

const markDirty = () => {
  isDirty.value = true;
};

const addCard = () => {
  editForm.cards.push({
    tenor: "1M",
    rateText: "0.00%",
    structureText: "100% call",
    exerciseText: props.tOneEnabled ? "最快行权：T+1" : "最快行权：T+5",
  });
  markDirty();
};

const removeCard = (idx: number) => {
  editForm.cards.splice(idx, 1);
  markDirty();
};

const buildFinalSheetData = (): QuoteSheetData => {
  const notes = editForm.notesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    securityName: editForm.securityName.trim(),
    fullCode: editForm.fullCode.trim(),
    quoteDate: editForm.quoteDate.trim(),
    cards: editForm.cards.map((c) => ({
      tenor: c.tenor.trim(),
      rateText: c.rateText.trim(),
      structureText: c.structureText.trim(),
      exerciseText: c.exerciseText.trim(),
    })),
    notes,
    validity: computedSheetData.value.validity,
  };
};

const imageCopied = ref(false);
const actionError = ref("");

const handleCopyImage = async () => {
  actionError.value = "";
  try {
    await copyQuoteSheetImage(buildFinalSheetData());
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
        <FileEdit class="w-3.5 h-3.5 text-zinc-500" />
        <span>报价单内容（可编辑，复制时生成图片）</span>
      </div>
      <div class="flex items-center gap-2">
        <!-- Quick T+5 / T+1 Toggle -->
        <div
          class="flex items-center bg-[#09090b] p-0.5 rounded-md border border-zinc-800"
          title="一键切换下方所有报价项的最快行权日"
        >
          <button
            type="button"
            @click.stop="setExerciseMode(false)"
            class="px-2 py-0.5 rounded text-[11px] font-mono transition-colors"
            :class="
              !tOneEnabled
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            T+5
          </button>
          <button
            type="button"
            @click.stop="setExerciseMode(true)"
            class="px-2 py-0.5 rounded text-[11px] font-mono transition-colors"
            :class="
              tOneEnabled
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            "
          >
            T+1
          </button>
        </div>

        <button
          v-if="isDirty"
          type="button"
          @click.stop="syncFromSource"
          class="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-400 hover:text-zinc-100 bg-transparent hover:bg-zinc-800 border border-zinc-800 transition-colors"
          title="恢复默认报价内容"
        >
          <RotateCcw class="w-3 h-3" />
          <span>重置</span>
        </button>
        <button
          type="button"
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
          <span>{{ imageCopied ? "已生成并复制图片" : "复制图片" }}</span>
        </button>
      </div>
    </div>

    <p v-if="actionError" class="text-[11px] text-amber-400">
      {{ actionError }}
    </p>

    <!-- Editable Text-Form Quote Sheet -->
    <div
      class="linear-panel rounded-lg p-4 space-y-4"
      @focusin="isEditing = true"
      @focusout="isEditing = false"
    >
      <!-- Editable Header Row -->
      <div class="grid grid-cols-12 gap-2.5 pb-3.5 border-b border-zinc-800">
        <div class="col-span-4 space-y-1">
          <label class="text-[10px] text-zinc-500 block">标的名称</label>
          <input
            v-model="editForm.securityName"
            @input="markDirty"
            type="text"
            class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-2.5 py-1.5 text-xs font-semibold text-zinc-100 focus:outline-none transition-colors"
          />
        </div>
        <div class="col-span-4 space-y-1">
          <label class="text-[10px] text-zinc-500 block">标的代码</label>
          <input
            v-model="editForm.fullCode"
            @input="markDirty"
            type="text"
            class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-2.5 py-1.5 text-xs font-mono font-semibold text-zinc-100 focus:outline-none transition-colors"
          />
        </div>
        <div class="col-span-4 space-y-1">
          <label class="text-[10px] text-zinc-500 block">报价时间</label>
          <input
            v-model="editForm.quoteDate"
            @input="markDirty"
            type="text"
            class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-2.5 py-1.5 text-xs font-mono text-zinc-300 focus:outline-none transition-colors"
          />
        </div>
      </div>

      <!-- Editable 3-Column Quote Items Grid -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[10px] text-zinc-500 uppercase tracking-wider font-medium">报价项明细</span>
          <button
            type="button"
            @click.stop="addCard"
            class="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <Plus class="w-3 h-3" />
            <span>新增一项</span>
          </button>
        </div>

        <div v-if="editForm.cards.length > 0" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div
            v-for="(card, idx) in editForm.cards"
            :key="idx"
            class="relative bg-[#09090b] border border-zinc-800 rounded-md p-2.5 space-y-1.5 group"
          >
            <button
              type="button"
              @click.stop="removeCard(idx)"
              class="absolute top-1.5 right-1.5 p-0.5 text-zinc-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
              title="移除此报价项"
            >
              <X class="w-3 h-3" />
            </button>

            <input
              v-model="card.tenor"
              @input="markDirty"
              type="text"
              placeholder="期限"
              class="w-16 mx-auto block text-center bg-zinc-900 border border-zinc-800 focus:border-zinc-500 rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold text-zinc-200 focus:outline-none"
            />
            <input
              v-model="card.rateText"
              @input="markDirty"
              type="text"
              placeholder="费率"
              class="w-full text-center bg-transparent border border-transparent hover:border-zinc-800 focus:border-zinc-500 rounded px-1 py-0.5 text-base font-mono font-bold text-emerald-400 tabular-nums focus:outline-none"
            />
            <input
              v-model="card.structureText"
              @input="markDirty"
              type="text"
              placeholder="结构"
              class="w-full text-center bg-transparent border border-transparent hover:border-zinc-800 focus:border-zinc-500 rounded px-1 py-0.5 text-xs text-zinc-300 focus:outline-none"
            />
            <input
              v-model="card.exerciseText"
              @input="markDirty"
              type="text"
              placeholder="最快行权"
              class="w-full text-center bg-transparent border border-transparent hover:border-zinc-800 focus:border-zinc-500 rounded px-1 py-0.5 text-[11px] text-zinc-500 focus:outline-none"
            />
          </div>
        </div>
        <div
          v-else
          class="py-6 text-center bg-[#09090b] rounded-md border border-zinc-800 text-xs text-zinc-500"
        >
          暂无报价项，可点击右上角「新增一项」
        </div>
      </div>

      <!-- Editable Notes Textarea -->
      <div class="space-y-1">
        <label class="text-[10px] text-zinc-500 block">底部说明（每行一条）</label>
        <textarea
          v-model="editForm.notesText"
          @input="markDirty"
          rows="3"
          class="w-full bg-[#09090b] border border-zinc-800 focus:border-zinc-500 rounded-md px-3 py-2 text-xs text-zinc-300 leading-relaxed focus:outline-none resize-none transition-colors"
        ></textarea>
      </div>
    </div>
  </div>
</template>

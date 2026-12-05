<script setup lang="ts">
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-vue-next";
import { useToast } from "../composables/useToast";

const { toasts, dismiss } = useToast();
</script>

<template>
  <Teleport to="body">
    <div class="fixed top-5 right-5 z-[100] flex flex-col gap-2.5 w-80 pointer-events-none">
      <TransitionGroup name="toast-slide">
        <div
          v-for="t in toasts"
          :key="t.id"
          class="pointer-events-auto flex items-start gap-3 px-3.5 py-3 rounded-lg border bg-[#111113] shadow-lg"
          :class="{
            'border-emerald-900 text-zinc-100': t.type === 'success',
            'border-red-900 text-zinc-100': t.type === 'error',
            'border-amber-900 text-zinc-100': t.type === 'warning',
            'border-zinc-700 text-zinc-100': t.type === 'info',
          }"
        >
          <CheckCircle2 v-if="t.type === 'success'" class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <AlertCircle v-else-if="t.type === 'error'" class="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <AlertTriangle v-else-if="t.type === 'warning'" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <Info v-else class="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />

          <div class="flex-1 min-w-0">
            <div class="text-xs font-semibold text-zinc-100 leading-snug">{{ t.title }}</div>
            <div v-if="t.description" class="text-[11px] text-zinc-400 mt-0.5 leading-relaxed break-words">
              {{ t.description }}
            </div>
          </div>

          <button
            @click="dismiss(t.id)"
            class="text-zinc-500 hover:text-zinc-200 transition-colors p-0.5 -mr-1"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

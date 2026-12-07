<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const isMaximized = ref(false);
let unlistenResize: (() => void) | null = null;

const syncMaximizedState = async () => {
  if (!isTauri) return;
  try {
    isMaximized.value = await getCurrentWindow().isMaximized();
  } catch {
    // Ignore outside Tauri
  }
};

onMounted(async () => {
  if (!isTauri) return;
  await syncMaximizedState();
  try {
    unlistenResize = await getCurrentWindow().onResized(() => {
      syncMaximizedState();
    });
  } catch {
    // Ignore
  }
});

onUnmounted(() => {
  if (unlistenResize) {
    unlistenResize();
    unlistenResize = null;
  }
});

const handleMinimize = async () => {
  if (!isTauri) return;
  try {
    await getCurrentWindow().minimize();
  } catch (err) {
    console.error("Window minimize failed:", err);
  }
};

const handleToggleMaximize = async () => {
  if (!isTauri) return;
  try {
    await getCurrentWindow().toggleMaximize();
    await syncMaximizedState();
  } catch (err) {
    console.error("Window toggleMaximize failed:", err);
  }
};

const handleClose = async () => {
  if (!isTauri) return;
  try {
    await getCurrentWindow().close();
  } catch (err) {
    console.error("Window close failed:", err);
  }
};
</script>

<template>
  <div class="flex items-center h-full shrink-0 border-l border-zinc-800/80 ml-2">
    <!-- Minimize -->
    <button
      type="button"
      @click="handleMinimize"
      class="window-ctrl-btn w-11 h-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
      title="最小化"
      aria-label="最小化"
    >
      <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
        <path d="M1.5 5.5H9.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
      </svg>
    </button>

    <!-- Maximize / Restore -->
    <button
      type="button"
      @click="handleToggleMaximize"
      class="window-ctrl-btn w-11 h-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
      :title="isMaximized ? '向下还原' : '最大化'"
      :aria-label="isMaximized ? '向下还原' : '最大化'"
    >
      <svg v-if="!isMaximized" width="11" height="11" viewBox="0 0 11 11" fill="none">
        <rect
          x="1.75"
          y="1.75"
          width="7.5"
          height="7.5"
          rx="1"
          stroke="currentColor"
          stroke-width="1.15"
        />
      </svg>
      <svg v-else width="11" height="11" viewBox="0 0 11 11" fill="none">
        <rect
          x="1.5"
          y="3.25"
          width="6.25"
          height="6.25"
          rx="0.9"
          stroke="currentColor"
          stroke-width="1.15"
        />
        <path
          d="M3.25 3.25V2.4C3.25 1.9 3.65 1.5 4.15 1.5H8.6C9.1 1.5 9.5 1.9 9.5 2.4V6.85C9.5 7.35 9.1 7.75 8.6 7.75H7.75"
          stroke="currentColor"
          stroke-width="1.15"
        />
      </svg>
    </button>

    <!-- Close -->
    <button
      type="button"
      @click="handleClose"
      class="window-ctrl-close w-11 h-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#e81123] transition-colors"
      title="关闭"
      aria-label="关闭"
    >
      <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
        <path
          d="M2 2L9 9M9 2L2 9"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  size?: number;
}>();
</script>

<template>
  <svg
    :width="size || 28"
    :height="size || 28"
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="ASTIN"
    class="shrink-0"
  >
    <rect
      x="2"
      y="2"
      width="60"
      height="60"
      rx="14"
      class="fill-zinc-100 stroke-zinc-200"
      stroke-width="2"
    />
    <path
      d="M32 14L49 49H42.2L38.3 40.6H28.8L31.4 35.2H35.8L32 27L21.8 49H15L32 14Z"
      class="fill-zinc-950"
    />
  </svg>
</template>

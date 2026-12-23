<script setup lang="ts">
// Selector circular de ángulo: se arrastra la aguja (0° a la derecha, positivo en sentido antihorario).
import { computed } from 'vue'

const props = defineProps<{ modelValue: number; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const R = 15
const rad = computed(() => (props.modelValue * Math.PI) / 180)
const x2 = computed(() => R * Math.cos(rad.value))
const y2 = computed(() => -R * Math.sin(rad.value))

function pick(e: PointerEvent): void {
  const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  const deg =
    (Math.atan2(box.top + box.height / 2 - e.clientY, e.clientX - (box.left + box.width / 2)) *
      180) /
    Math.PI
  emit('update:modelValue', Math.round(deg * 100) / 100)
}
function down(e: PointerEvent): void {
  ;(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId)
  pick(e)
}
function move(e: PointerEvent): void {
  if ((e.currentTarget as SVGSVGElement).hasPointerCapture(e.pointerId)) pick(e)
}
</script>

<template>
  <svg
    class="dial"
    width="28"
    height="28"
    viewBox="-18 -18 36 36"
    role="slider"
    :aria-label="label"
    :aria-valuenow="Math.round(modelValue)"
    @pointerdown="down"
    @pointermove="move"
  >
    <circle :r="R" fill="none" stroke="currentColor" stroke-width="2" />
    <line x1="0" y1="0" :x2="x2" :y2="y2" stroke="currentColor" stroke-width="1.5" />
  </svg>
</template>

<style scoped>
.dial {
  flex: none;
  color: var(--icon);
  cursor: pointer;
}
.dial:hover {
  color: var(--icon-active);
}
</style>

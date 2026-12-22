<script setup lang="ts">
// Campo numérico con icono a la izquierda y unidad a la derecha. Confirma con «change»
// (Intro o al salir); `modelValue` indefinido = valores mixtos.
import PtIcon from '@/components/PtIcon.vue'

defineOptions({ inheritAttrs: false })
defineProps<{
  modelValue: number | undefined
  icon?: string
  unit?: string
  label: string
  min?: number
  max?: number
  step?: number
  mixed?: string
  width?: number
}>()
const emit = defineEmits<{ commit: [value: number] }>()

function onChange(e: Event): void {
  const v = Number.parseFloat((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) emit('commit', v)
}
</script>

<template>
  <span class="field" :style="width ? { width: `${width}px` } : undefined">
    <PtIcon v-if="icon" :name="icon" class="lead" />
    <input
      v-bind="$attrs"
      class="pt-input"
      :class="{ 'has-icon': !!icon, 'has-unit': !!unit }"
      type="number"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue ?? ''"
      :placeholder="modelValue === undefined ? mixed : ''"
      :aria-label="label"
      :data-tip="label"
      @change="onChange"
    />
    <span v-if="unit" class="unit">{{ unit }}</span>
  </span>
</template>

<style scoped>
.field {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 84px;
  color: var(--icon);
}
.lead {
  position: absolute;
  left: 4px;
  pointer-events: none;
}
.has-icon {
  padding-left: 24px;
}
.has-unit {
  padding-right: 20px;
}
.unit {
  position: absolute;
  right: 6px;
  color: var(--text-secondary);
  pointer-events: none;
}
</style>

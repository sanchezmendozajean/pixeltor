<script setup lang="ts" generic="T extends string">
// Fila de botones con icono, uno activo (extremos, esquinas y alineación del contorno).
// Con `modelValue` indefinido (selección mixta) no se marca ninguno.
import PtIcon from '@/components/PtIcon.vue'

defineProps<{
  modelValue: T | undefined
  options: ReadonlyArray<{ id: T; icon: string; label: string }>
  /** Nombre accesible del grupo. */
  label: string
}>()
defineEmits<{ 'update:modelValue': [value: T] }>()
</script>

<template>
  <div class="choice" role="group" :aria-label="label">
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      class="opt"
      :class="{ 'is-active': modelValue === o.id }"
      :aria-pressed="modelValue === o.id"
      :aria-label="o.label"
      :data-tip="o.label"
      :data-value="o.id"
      @click="$emit('update:modelValue', o.id)"
    >
      <PtIcon :name="o.icon" />
    </button>
  </div>
</template>

<style scoped>
.choice {
  display: inline-flex;
  flex: none;
  padding: 1px;
  gap: 1px;
  background: var(--bg-input);
  border: 1px solid var(--border-input);
  border-radius: var(--radius-sm);
}
.opt {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--icon);
  cursor: default;
}
.opt:hover {
  background: var(--bg-hover);
  color: var(--icon-active);
}
.opt.is-active {
  background: var(--bg-active);
  color: var(--icon-active);
}
</style>

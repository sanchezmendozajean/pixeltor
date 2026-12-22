<script setup lang="ts">
// Sección plegable de un panel: título en negrita con chevrón (misma estructura que Victoria).
import { ref } from 'vue'
import PtIcon from '@/components/PtIcon.vue'

const props = withDefaults(defineProps<{ title: string; defaultOpen?: boolean }>(), {
  defaultOpen: true
})
const open = ref(props.defaultOpen)
</script>

<template>
  <section class="psec">
    <header class="head">
      <button type="button" class="toggle" :aria-expanded="open" @click="open = !open">
        <PtIcon :name="open ? 'chevDown' : 'chevRight'" />
        <span>{{ title }}</span>
      </button>
      <slot name="actions" />
    </header>
    <div v-if="open" class="body"><slot /></div>
  </section>
</template>

<style scoped>
.psec {
  border-top: 1px solid var(--border-subtle);
}
.psec:first-child {
  border-top: 0;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
  padding: 0 var(--space-3);
}
.toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-primary);
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: default;
}
.toggle :deep(svg) {
  color: var(--icon);
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4) var(--space-4);
}
</style>

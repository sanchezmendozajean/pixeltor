<script setup lang="ts">
// Panel Buscatrazos: operaciones booleanas entre formas y trazados compuestos.
// Cada botón es una acción del registro (menú Objeto), con su atajo y estado habilitado.
import { actionLabel, execute, isEnabled } from '@/actions/registry'

const OPS = ['object.pf.unite', 'object.pf.minusFront', 'object.pf.intersect', 'object.pf.exclude']
const COMPOUND = ['object.compound', 'object.releaseCompound']
</script>

<template>
  <div class="pf">
    <button
      v-for="id in OPS"
      :key="id"
      type="button"
      class="pt-btn pt-btn--secondary"
      :class="{ 'is-dim': !isEnabled(id) }"
      :data-action="id"
      @click="execute(id)"
    >
      {{ actionLabel(id) }}
    </button>
    <div class="sep" />
    <button
      v-for="id in COMPOUND"
      :key="id"
      type="button"
      class="pt-btn pt-btn--secondary"
      :class="{ 'is-dim': !isEnabled(id) }"
      :data-action="id"
      @click="execute(id)"
    >
      {{ actionLabel(id) }}
    </button>
  </div>
</template>

<style scoped>
.pf {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  padding: var(--space-5);
}
.sep {
  height: 1px;
  background: var(--border);
  margin: var(--space-2) 0;
}
.pf :deep(.is-dim) {
  opacity: 0.5;
}
</style>

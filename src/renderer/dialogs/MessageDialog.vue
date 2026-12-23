<script setup lang="ts">
// Aviso con botones pedido por el proceso principal (p. ej. las actualizaciones). Va en la propia
// aplicación, con su estilo, en lugar del diálogo del sistema. Si hay varios, se muestran en cola.
import { computed, nextTick, onBeforeUnmount, watch } from 'vue'
import DialogClose from '@/components/DialogClose.vue'
import PtIcon from '@/components/PtIcon.vue'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const current = computed(() => ui.messages[0] ?? null)

function answer(index: number): void {
  const m = ui.messages.shift()
  if (m) window.pixeltor.answerMessageBox(m.id, index)
}

/** Esc equivale al botón de cancelar del aviso. Se captura antes que los demás atajos. */
function onKey(e: KeyboardEvent): void {
  const m = current.value
  if (!m || e.key !== 'Escape') return
  e.stopPropagation()
  e.preventDefault()
  answer(m.cancelId)
}
window.addEventListener('keydown', onKey, true)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))

// El botón por defecto recibe el foco: Intro lo activa.
watch(
  current,
  async (m) => {
    if (!m) return
    await nextTick()
    document.querySelector<HTMLButtonElement>('[data-default="true"]')?.focus()
  },
  { immediate: true, flush: 'post' }
)
</script>

<template>
  <div v-if="current" class="pt-scrim scrim" data-testid="message-box">
    <div
      class="pt-dialog box"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="msg-title"
      :aria-describedby="current.detail ? 'msg-detail' : undefined"
    >
      <DialogClose class="x" @click="answer(current.cancelId)" />
      <div class="body">
        <span class="icon" :class="`is-${current.type}`"
          ><PtIcon :name="current.type === 'error' ? 'warning' : 'info'"
        /></span>
        <div class="text">
          <p id="msg-title" class="title">{{ current.message }}</p>
          <p v-if="current.detail" id="msg-detail" class="pt-hint detail">{{ current.detail }}</p>
        </div>
      </div>
      <div class="pt-dialog__foot">
        <button
          v-for="(label, i) in current.buttons"
          :key="i"
          type="button"
          class="pt-btn pt-btn--lg"
          :class="i === current.defaultId ? 'pt-btn--primary' : 'pt-btn--secondary'"
          :data-default="i === current.defaultId"
          @click="answer(i)"
        >
          {{ label }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Por encima de cualquier otro diálogo abierto. */
.scrim {
  z-index: 60;
}
.box {
  position: relative;
  width: 420px;
  max-width: calc(100% - 32px);
}
.x {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
}
.body {
  display: flex;
  gap: var(--space-5);
  padding: var(--space-6);
}
.icon {
  flex: none;
  color: var(--accent-text);
}
.icon.is-error {
  color: var(--danger);
}
.text {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}
.text p {
  margin: 0;
}
.title {
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.35;
}
.detail {
  font-size: var(--fs-sm);
}
</style>

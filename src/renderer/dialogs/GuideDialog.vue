<script setup lang="ts">
// Posición de una guía (doble clic sobre ella): admite expresiones como «50%» o «100% - 10».
import DialogClose from '@/components/DialogClose.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { duplicateGuide, evalGuideExpr, previewGuidePos, setGuidePos } from '@core/index'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'

const ui = useUiStore()
const docs = useDocumentsStore()
const text = ref('')
const input = ref<HTMLInputElement>()
/** Ver la guía en la posición escrita antes de aplicarla. */
const preview = ref(false)
/** Posición de la guía al abrir el diálogo (para restaurarla). */
let original = 0

const size = computed(() => {
  const img = docs.session?.image
  if (!img || !ui.guideDialog) return 0
  return ui.guideDialog.axis === 'v' ? img.width : img.height
})
/** Posición resultante (entera) o null si la expresión no es válida. */
const result = computed(() => evalGuideExpr(text.value, size.value))

watch(
  () => ui.guideDialog,
  async (g) => {
    if (!g) return
    const cur = docs.session?.image.guides?.find((x) => x.id === g.id)
    original = cur?.pos ?? 0
    text.value = String(Math.floor(original))
    preview.value = false
    await nextTick()
    input.value?.focus()
    input.value?.select()
  }
)

/** La guía vuelve a su sitio si estaba en vista previa. */
function restore(): void {
  const g = ui.guideDialog
  const s = docs.session
  if (g && s) previewGuidePos(s, g.id, null, original)
}

// la vista previa sigue lo que se escribe mientras la expresión sea válida
watch([preview, result], () => {
  const g = ui.guideDialog
  const s = docs.session
  if (!g || !s) return
  if (preview.value && result.value !== null) previewGuidePos(s, g.id, result.value, original)
  else restore()
})

function close(): void {
  restore()
  ui.guideDialog = null
}

function submit(): void {
  const g = ui.guideDialog
  const s = docs.session
  if (!g || !s || result.value === null) return
  // la vista previa no deja historial: se devuelve la guía y se aplica como un único paso
  restore()
  setGuidePos(s, g.id, result.value)
  ui.guideDialog = null
}

/** Copiar: deja la guía donde está y crea otra igual en la posición escrita. */
function copy(): void {
  const g = ui.guideDialog
  const s = docs.session
  if (!g || !s || result.value === null) return
  restore()
  duplicateGuide(s, g.id, result.value)
  ui.guideDialog = null
}

function onKey(e: KeyboardEvent): void {
  if (ui.guideDialog && e.key === 'Escape') {
    e.stopImmediatePropagation()
    close()
  }
}
window.addEventListener('keydown', onKey, true)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div v-if="ui.guideDialog" class="pt-scrim" @pointerdown.self="close">
    <form
      class="pt-dialog box"
      role="dialog"
      aria-modal="true"
      :aria-label="t('guideDialog.title')"
      @submit.prevent="submit"
    >
      <div class="pt-dialog__head">
        {{ t(ui.guideDialog.axis === 'v' ? 'guideDialog.titleV' : 'guideDialog.titleH') }}
        <DialogClose @click="close" />
      </div>
      <div class="body">
        <div class="pt-formrow">
          <label for="guide-pos">{{ t('guideDialog.position') }}</label>
          <input
            id="guide-pos"
            ref="input"
            v-model="text"
            class="pt-input"
            data-testid="guide-pos"
            spellcheck="false"
            autocomplete="off"
          />
        </div>
        <p v-if="result !== null" class="pt-hint">
          {{ t('guideDialog.result', { n: result, size }) }}
        </p>
        <p v-else class="pt-errmsg">{{ t('guideDialog.invalid') }}</p>
        <p class="pt-hint">{{ t('guideDialog.hint') }}</p>
      </div>
      <div class="pt-dialog__foot">
        <label class="pt-check-label preview">
          <input v-model="preview" type="checkbox" data-testid="guide-preview" />
          {{ t('guideDialog.preview') }}
        </label>
        <button
          type="button"
          class="pt-btn pt-btn--secondary pt-btn--lg"
          data-testid="guide-copy"
          :disabled="result === null"
          @click="copy"
        >
          {{ t('guideDialog.copy') }}
        </button>
        <button type="button" class="pt-btn pt-btn--secondary pt-btn--lg" @click="close">
          {{ t('guideDialog.cancel') }}
        </button>
        <button type="submit" class="pt-btn pt-btn--primary pt-btn--lg" :disabled="result === null">
          {{ t('guideDialog.apply') }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.box {
  width: 340px;
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-6);
}
.preview {
  margin-right: auto;
}
</style>

<script setup lang="ts">
// Mover… (Intro con formas seleccionadas): posición, rotación y copias con vista previa en vivo.
// Todo el diálogo es un único paso de historial; Cancelar y la equis no dejan rastro.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import AngleDial from '@/components/AngleDial.vue'
import DialogClose from '@/components/DialogClose.vue'
import PtIcon from '@/components/PtIcon.vue'
import { MoveTransform, type MoveParams } from '@core/index'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'

const ui = useUiStore()
const docs = useDocumentsStore()
const first = ref<HTMLInputElement>()

const dx = ref(0)
const dy = ref(0)
/** Distancia y dirección del desplazamiento: la dirección se guarda aparte para no perderla con distancia 0. */
const dist = ref(0)
const dir = ref(0)
const rotation = ref(0)
const preview = ref(true)
const duplicate = ref(false)
const copies = ref(1)
/** Desplazamiento del diálogo (se arrastra por la cabecera para ver el lienzo). */
const offset = ref({ x: 0, y: 0 })

let mt: MoveTransform | null = null
let done = false

const params = computed<MoveParams>(() => ({
  dx: dx.value,
  dy: dy.value,
  rotation: rotation.value,
  copies: duplicate.value ? Math.max(1, Math.round(copies.value)) : 0
}))

function setVector(x: number, y: number): void {
  dx.value = Math.round(x)
  dy.value = Math.round(y)
  dist.value = Math.hypot(dx.value, dy.value)
  if (dx.value !== 0 || dy.value !== 0)
    dir.value = (Math.atan2(-dy.value, dx.value) * 180) / Math.PI
}
function polar(): void {
  const a = (dir.value * Math.PI) / 180
  dx.value = Math.round(dist.value * Math.cos(a))
  dy.value = Math.round(-dist.value * Math.sin(a))
}
function setDist(v: number): void {
  dist.value = Math.max(0, v)
  polar()
}
function setDir(v: number): void {
  dir.value = v
  polar()
}
const num = (e: Event): number | null => {
  const v = Number.parseFloat((e.target as HTMLInputElement).value)
  return Number.isFinite(v) ? v : null
}
const onField = (fn: (v: number) => void) => (e: Event) => {
  const v = num(e)
  if (v !== null) fn(v)
  else (e.target as HTMLInputElement).value = ''
}

watch(
  () => ui.transformDialog,
  async (open) => {
    if (!open) return
    const s = docs.session
    done = false
    dx.value = dy.value = dist.value = dir.value = rotation.value = 0
    duplicate.value = false
    copies.value = 1
    preview.value = true
    offset.value = { x: 0, y: 0 }
    mt = s ? new MoveTransform(s, s.selectedShapes) : null
    if (!mt?.usable) {
      mt?.cancel()
      mt = null
      ui.transformDialog = false
      return
    }
    await nextTick()
    first.value?.focus()
    first.value?.select()
  }
)

// La vista previa sigue lo que se escribe; sin ella, el documento se queda como estaba.
watch([params, preview], () => {
  if (!mt || !ui.transformDialog) return
  mt.apply(preview.value ? params.value : { dx: 0, dy: 0, rotation: 0, copies: 0 })
})

function finish(): void {
  mt = null
  done = true
  ui.transformDialog = false
}
function cancel(): void {
  if (mt && !done) mt.cancel()
  finish()
}
function accept(): void {
  if (!mt) return
  mt.apply(params.value)
  mt.end(duplicate.value ? 'Mover y duplicar' : 'Mover')
  finish()
}
/** Copiar: los originales se quedan y se crea una copia con el movimiento escrito. */
function copy(): void {
  if (!mt) return
  mt.apply({ ...params.value, copies: 1 })
  mt.end('Duplicar y mover')
  finish()
}

function onKey(e: KeyboardEvent): void {
  if (ui.transformDialog && e.key === 'Escape') {
    e.stopImmediatePropagation()
    e.preventDefault()
    cancel()
  }
}
window.addEventListener('keydown', onKey, true)
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  if (mt && !done) mt.cancel()
})

function dragStart(e: PointerEvent): void {
  if ((e.target as HTMLElement).closest('button')) return
  const sx = e.clientX - offset.value.x
  const sy = e.clientY - offset.value.y
  const move = (ev: PointerEvent): void => {
    offset.value = { x: ev.clientX - sx, y: ev.clientY - sy }
  }
  const up = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}
</script>

<template>
  <div v-if="ui.transformDialog" class="pt-scrim clear" data-testid="transform-dialog">
    <form
      class="pt-dialog box"
      role="dialog"
      aria-modal="true"
      :aria-label="t('transform.title')"
      :style="{ transform: `translate(${offset.x}px, ${offset.y}px)` }"
      novalidate
      @submit.prevent="accept"
    >
      <div class="pt-dialog__head head" @pointerdown="dragStart">
        <PtIcon name="move" class="ic" />
        {{ t('transform.title') }}
        <DialogClose @click="cancel" />
      </div>
      <div class="body">
        <fieldset>
          <legend>{{ t('transform.position') }}</legend>
          <div class="pt-formrow">
            <label for="tf-h">{{ t('transform.horizontal') }}</label>
            <span class="pt-numbox">
              <input
                id="tf-h"
                ref="first"
                class="pt-input"
                type="number"
                step="1"
                data-testid="move-h"
                :value="dx"
                @change="onField((v) => setVector(v, dy))($event)"
              />
              <span class="pt-unit">px</span>
            </span>
          </div>
          <div class="pt-formrow">
            <label for="tf-v">{{ t('transform.vertical') }}</label>
            <span class="pt-numbox">
              <input
                id="tf-v"
                class="pt-input"
                type="number"
                step="1"
                data-testid="move-v"
                :value="dy"
                @change="onField((v) => setVector(dx, v))($event)"
              />
              <span class="pt-unit">px</span>
            </span>
          </div>
          <hr />
          <div class="pt-formrow">
            <label for="tf-d">{{ t('transform.distance') }}</label>
            <span class="pt-numbox">
              <input
                id="tf-d"
                class="pt-input"
                type="number"
                min="0"
                step="any"
                data-testid="move-distance"
                :value="Math.round(dist * 100) / 100"
                @change="onField(setDist)($event)"
              />
              <span class="pt-unit">px</span>
            </span>
          </div>
          <div class="pt-formrow">
            <label for="tf-a">{{ t('transform.angle') }}</label>
            <span class="angle">
              <AngleDial
                :model-value="dir"
                :label="t('transform.angle')"
                @update:model-value="setDir"
              />
              <span class="pt-numbox">
                <input
                  id="tf-a"
                  class="pt-input"
                  type="number"
                  step="any"
                  data-testid="move-angle"
                  :value="Math.round(dir * 100) / 100"
                  @change="onField(setDir)($event)"
                />
                <span class="pt-unit">°</span>
              </span>
            </span>
          </div>
          <p class="pt-hint hint">{{ t('transform.hint') }}</p>
        </fieldset>
        <fieldset>
          <legend>{{ t('transform.rotation') }}</legend>
          <div class="pt-formrow">
            <label for="tf-r">{{ t('transform.angle') }}</label>
            <span class="angle">
              <AngleDial v-model="rotation" :label="t('transform.rotation')" />
              <span class="pt-numbox">
                <input
                  id="tf-r"
                  class="pt-input"
                  type="number"
                  step="any"
                  data-testid="move-rotation"
                  :value="rotation"
                  @change="onField((v) => (rotation = v))($event)"
                />
                <span class="pt-unit">°</span>
              </span>
            </span>
          </div>
        </fieldset>
        <fieldset>
          <legend>{{ t('transform.options') }}</legend>
          <!-- Sin patrones en el documento: las dos opciones se muestran como en Victoria, bloqueadas. -->
          <div class="opts">
            <label class="pt-check-label off"
              ><input type="checkbox" checked disabled /> {{ t('transform.objects') }}</label
            >
            <label class="pt-check-label off"
              ><input type="checkbox" disabled /> {{ t('transform.patterns') }}</label
            >
          </div>
        </fieldset>
        <label class="pt-check-label">
          <input v-model="preview" type="checkbox" data-testid="transform-preview" />
          {{ t('transform.preview') }}
        </label>
        <div class="dup">
          <label class="pt-check-label">
            <input v-model="duplicate" type="checkbox" data-testid="transform-duplicate" />
            {{ t('transform.duplicate') }}
          </label>
          <span class="pt-spacer" />
          <label for="tf-c" :class="{ off: !duplicate }">{{ t('transform.copies') }}</label>
          <input
            id="tf-c"
            class="pt-input copies"
            type="number"
            min="1"
            max="999"
            step="1"
            data-testid="transform-copies"
            :disabled="!duplicate"
            :value="copies"
            @change="onField((v) => (copies = Math.min(999, Math.max(1, Math.round(v)))))($event)"
          />
        </div>
      </div>
      <div class="pt-dialog__foot">
        <button
          type="button"
          class="pt-btn pt-btn--secondary pt-btn--lg"
          data-testid="transform-copy"
          @click="copy"
        >
          {{ t('transform.copy') }}
        </button>
        <button
          type="button"
          class="pt-btn pt-btn--secondary pt-btn--lg"
          data-testid="transform-cancel"
          @click="cancel"
        >
          {{ t('transform.cancel') }}
        </button>
        <button type="submit" class="pt-btn pt-btn--primary pt-btn--lg" data-testid="transform-ok">
          {{ t('transform.apply') }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
/* Sin velo: se ve el lienzo mientras se previsualiza; solo el diálogo recibe el puntero. */
.clear {
  background: transparent;
  pointer-events: none;
}
.box {
  width: 330px;
  pointer-events: auto;
}
.head {
  gap: var(--space-4);
  cursor: default;
}
.ic {
  color: var(--icon);
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-6);
}
fieldset {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-1) var(--space-5) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}
legend {
  padding: 0 var(--space-2);
  color: var(--text-secondary);
}
hr {
  width: 100%;
  margin: var(--space-1) 0;
  border: 0;
  border-top: 1px solid var(--border-subtle);
}
.angle {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: 28px;
}
.hint {
  margin: 0;
}
.opts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-6);
}
.angle .pt-numbox {
  flex: 1;
}
.dup {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.copies {
  width: 70px;
}
.off {
  color: var(--text-disabled);
}
</style>

<script setup lang="ts">
// Panel Contorno (specs/05): grosor, alineación, esquinas, extremos y desplazamiento del contorno
// de las formas seleccionadas. Edita el contorno elegido en Apariencia o, si no, el de más arriba.
import { computed } from 'vue'
import { STROKE_LIMITS, setShapesPaint, setStrokeProps, strokeTargets } from '@core/index'
import type { StrokePatch } from '@core/index'
import type { Stroke } from '@core/model/shapes'
import { hexToRgba } from '@/stores/colorUtil'
import { useColorsStore } from '@/stores/colors'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'

const docs = useDocumentsStore()
const ui = useUiStore()
const colors = useColorsStore()

const hasSelection = computed(() => {
  void docs.rev
  return (docs.session?.selectedShapes.length ?? 0) > 0
})

/** Contornos que se editan, uno por forma. */
const targets = computed<Stroke[]>(() => {
  void docs.rev
  const s = docs.session
  if (!s || !s.selectedShapes.length) return []
  return strokeTargets(s, s.selectedShapes, ui.activeAttr || undefined)
})

/** Valor común de la propiedad, o undefined si los contornos difieren (selección mixta). */
function common<K extends keyof StrokePatch>(key: K): Stroke[K] | undefined {
  const list = targets.value
  if (!list.length) return undefined
  const first = list[0]![key]
  return list.every((st) => st[key] === first) ? first : undefined
}

const width = computed(() => common('width'))
const align = computed(() => common('align'))
const join = computed(() => common('join'))
const cap = computed(() => common('cap'))
const miterLimit = computed(() => common('miterLimit'))
const offset = computed(() => common('offset'))
// Con valores mezclados se muestran todos los campos que dependen de ellos.
const showMiter = computed(() => join.value === undefined || join.value === 'miter')
const showOffset = computed(() => align.value === undefined || align.value !== 'center')

function apply(patch: StrokePatch): void {
  const s = docs.session
  if (!s || !s.selectedShapes.length) return
  setStrokeProps(s, s.selectedShapes, patch, ui.activeAttr || undefined)
}
function setNum(key: 'width' | 'offset' | 'miterLimit', e: Event): void {
  const v = Number.parseFloat((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) apply({ [key]: v })
}
function setEnum(key: 'align' | 'cap' | 'join', e: Event): void {
  apply({ [key]: (e.target as HTMLSelectElement).value } as StrokePatch)
}

/** Las formas seleccionadas no tienen contorno: se añade uno con el color de contorno actual. */
function addStroke(): void {
  const s = docs.session
  if (!s || !s.selectedShapes.length) return
  const v = hexToRgba(colors.stroke)
  setShapesPaint(s, s.selectedShapes, 'stroke', true, {
    r: (v >>> 24) & 255,
    g: (v >>> 16) & 255,
    b: (v >>> 8) & 255,
    a: v & 255
  })
}
</script>

<template>
  <div class="stroke" data-testid="stroke-panel">
    <p v-if="!hasSelection" class="hint">{{ t('stroke.empty') }}</p>
    <template v-else-if="!targets.length">
      <p class="hint">{{ t('stroke.none') }}</p>
      <button
        type="button"
        class="pt-btn pt-btn--secondary"
        data-action="stroke.add"
        @click="addStroke"
      >
        {{ t('stroke.add') }}
      </button>
    </template>
    <template v-else>
      <div class="line">
        <label for="stroke-width">{{ t('properties.width') }}</label>
        <input
          id="stroke-width"
          class="pt-input w"
          type="number"
          :min="STROKE_LIMITS.width.min"
          :max="STROKE_LIMITS.width.max"
          :value="width ?? ''"
          :placeholder="width === undefined ? t('stroke.mixed') : ''"
          @change="setNum('width', $event)"
        />
      </div>
      <div class="line">
        <label for="stroke-align">{{ t('properties.align') }}</label>
        <select
          id="stroke-align"
          class="pt-select"
          :value="align ?? ''"
          @change="setEnum('align', $event)"
        >
          <option v-if="align === undefined" value="" disabled>{{ t('stroke.mixed') }}</option>
          <option value="center">{{ t('properties.alignCenter') }}</option>
          <option value="inside">{{ t('properties.alignInside') }}</option>
          <option value="outside">{{ t('properties.alignOutside') }}</option>
        </select>
      </div>
      <div v-if="showOffset" class="line">
        <label for="stroke-offset">{{ t('appearance.offset') }}</label>
        <input
          id="stroke-offset"
          class="pt-input w"
          type="number"
          :min="STROKE_LIMITS.offset.min"
          :max="STROKE_LIMITS.offset.max"
          :value="offset ?? ''"
          :placeholder="offset === undefined ? t('stroke.mixed') : ''"
          @change="setNum('offset', $event)"
        />
      </div>
      <div class="line">
        <label for="stroke-join">{{ t('appearance.join') }}</label>
        <select
          id="stroke-join"
          class="pt-select"
          :value="join ?? ''"
          @change="setEnum('join', $event)"
        >
          <option v-if="join === undefined" value="" disabled>{{ t('stroke.mixed') }}</option>
          <option value="miter">{{ t('appearance.joinMiter') }}</option>
          <option value="round">{{ t('appearance.joinRound') }}</option>
          <option value="bevel">{{ t('appearance.joinBevel') }}</option>
        </select>
      </div>
      <div v-if="showMiter" class="line">
        <label for="stroke-miter">{{ t('appearance.miterLimit') }}</label>
        <input
          id="stroke-miter"
          class="pt-input w"
          type="number"
          step="0.5"
          :min="STROKE_LIMITS.miterLimit.min"
          :max="STROKE_LIMITS.miterLimit.max"
          :value="miterLimit ?? ''"
          :placeholder="miterLimit === undefined ? t('stroke.mixed') : ''"
          @change="setNum('miterLimit', $event)"
        />
      </div>
      <div class="line">
        <label for="stroke-cap">{{ t('appearance.cap') }}</label>
        <select
          id="stroke-cap"
          class="pt-select"
          :value="cap ?? ''"
          @change="setEnum('cap', $event)"
        >
          <option v-if="cap === undefined" value="" disabled>{{ t('stroke.mixed') }}</option>
          <option value="butt">{{ t('appearance.capButt') }}</option>
          <option value="round">{{ t('appearance.capRound') }}</option>
          <option value="square">{{ t('appearance.capSquare') }}</option>
        </select>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stroke {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
}
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}
.line label {
  color: var(--text-secondary);
}
.w {
  width: 72px;
}
.hint {
  margin: 0;
  color: var(--text-secondary);
}
</style>

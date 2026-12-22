<script setup lang="ts">
// Panel Contorno (specs/05): grosor, alineación, esquinas, extremos y desplazamiento del contorno
// de las formas seleccionadas. Edita el contorno elegido en Apariencia o, si no, el de más arriba.
import { computed } from 'vue'
import { STROKE_LIMITS, setShapesPaint, setStrokeProps, strokeTargets } from '@core/index'
import type { StrokePatch } from '@core/index'
import type { Stroke } from '@core/model/shapes'
import PtIcon from '@/components/PtIcon.vue'
import { hexToRgba } from '@/stores/colorUtil'
import { useColorsStore } from '@/stores/colors'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import IconChoice from '@/components/IconChoice.vue'
import IconField from '@/components/IconField.vue'
import PanelSection from '@/components/PanelSection.vue'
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
function setEnum(key: 'align' | 'cap' | 'join', value: string): void {
  apply({ [key]: value } as StrokePatch)
}

const ALIGN = [
  { id: 'center', icon: 'strokeCenter', label: t('properties.alignCenter') },
  { id: 'inside', icon: 'strokeInside', label: t('properties.alignInside') },
  { id: 'outside', icon: 'strokeOutside', label: t('properties.alignOutside') }
] as const
const JOIN = [
  { id: 'miter', icon: 'joinMiter', label: t('appearance.joinMiter') },
  { id: 'round', icon: 'joinRound', label: t('appearance.joinRound') },
  { id: 'bevel', icon: 'joinBevel', label: t('appearance.joinBevel') }
] as const
const CAP = [
  { id: 'butt', icon: 'capButt', label: t('appearance.capButt') },
  { id: 'round', icon: 'capRound', label: t('appearance.capRound') },
  { id: 'square', icon: 'capSquare', label: t('appearance.capSquare') }
] as const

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
    <div v-else-if="!targets.length" class="none">
      <p class="hint">{{ t('stroke.none') }}</p>
      <button
        type="button"
        class="pt-btn pt-btn--secondary"
        data-action="stroke.add"
        @click="addStroke"
      >
        <PtIcon name="addStroke" />
        {{ t('stroke.add') }}
      </button>
    </div>
    <template v-else>
      <PanelSection :title="t('stroke.section')">
        <div class="row">
          <span class="lbl">{{ t('stroke.weight') }}</span>
          <IconField
            id="stroke-width"
            :model-value="width"
            icon="strokeWidth"
            unit="px"
            :label="t('properties.width')"
            :min="STROKE_LIMITS.width.min"
            :max="STROKE_LIMITS.width.max"
            :mixed="t('stroke.mixed')"
            @commit="(v) => apply({ width: v })"
          />
        </div>
        <div class="row">
          <span class="lbl">{{ t('stroke.alignShort') }}</span>
          <IconChoice
            :model-value="align"
            :options="ALIGN"
            :label="t('properties.align')"
            @update:model-value="(v) => setEnum('align', v)"
          />
        </div>
        <div v-if="showOffset" class="row">
          <span class="lbl">{{ t('appearance.offset') }}</span>
          <IconField
            :model-value="offset"
            icon="strokeOffset"
            unit="px"
            :label="t('appearance.offset')"
            :min="STROKE_LIMITS.offset.min"
            :max="STROKE_LIMITS.offset.max"
            :mixed="t('stroke.mixed')"
            @commit="(v) => apply({ offset: v })"
          />
        </div>
      </PanelSection>
      <PanelSection :title="t('stroke.shape')">
        <div class="row">
          <span class="lbl">{{ t('appearance.join') }}</span>
          <IconChoice
            :model-value="join"
            :options="JOIN"
            :label="t('appearance.join')"
            @update:model-value="(v) => setEnum('join', v)"
          />
          <IconField
            v-if="showMiter"
            :model-value="miterLimit"
            unit="x"
            :label="t('appearance.miterLimit')"
            :min="STROKE_LIMITS.miterLimit.min"
            :max="STROKE_LIMITS.miterLimit.max"
            :step="0.5"
            :mixed="t('stroke.mixed')"
            :width="60"
            @commit="(v) => apply({ miterLimit: v })"
          />
        </div>
        <div class="row">
          <span class="lbl">{{ t('appearance.cap') }}</span>
          <IconChoice
            :model-value="cap"
            :options="CAP"
            :label="t('appearance.cap')"
            @update:model-value="(v) => setEnum('cap', v)"
          />
        </div>
      </PanelSection>
    </template>
  </div>
</template>

<style scoped>
.stroke {
  display: flex;
  flex-direction: column;
}
.row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: 24px;
}
.lbl {
  width: 76px;
  flex: none;
  color: var(--text-secondary);
}
.none {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-4);
  padding: var(--space-5);
}
.hint {
  margin: 0;
  padding: var(--space-5);
  color: var(--text-secondary);
}
.none .hint {
  padding: 0;
}
</style>

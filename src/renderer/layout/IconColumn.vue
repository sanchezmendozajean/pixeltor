<script setup lang="ts">
// Columna de iconos con los paneles que no caben en el dock. Cada uno abre como ventana flotante
// que se arrastra por la cabecera, se redimensiona por los bordes y recuerda su sitio y tamaño.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Panel, { type PanelTab } from './Panel.vue'
import PtIcon from '@/components/PtIcon.vue'
import AlignPanel from '@/panels/AlignPanel.vue'
import GradientPanel from '@/panels/GradientPanel.vue'
import NavigatorPanel from '@/panels/NavigatorPanel.vue'
import PathfinderPanel from '@/panels/PathfinderPanel.vue'
import PreviewPanel from '@/panels/PreviewPanel.vue'
import StrokePanel from '@/panels/StrokePanel.vue'
import StylesPanel from '@/panels/StylesPanel.vue'
import { t, type I18nKey } from '@/i18n'
import {
  FLOAT_KEY,
  fitGeom,
  moveGeom,
  parseGeoms,
  resizeGeom,
  type Edges,
  type Geom
} from './floatPanel'

interface Entry {
  id: string
  icon: string
  label: I18nKey
}

const GROUPS: Entry[][] = [
  [
    { id: 'navigator', icon: 'navigator', label: 'panels.navigator' },
    { id: 'align', icon: 'align', label: 'panels.align' }
  ],
  [
    { id: 'stroke', icon: 'stroke', label: 'panels.stroke' },
    { id: 'gradient', icon: 'gradientp', label: 'panels.gradient' },
    { id: 'styles', icon: 'styles', label: 'panels.styles' }
  ],
  [
    { id: 'preview', icon: 'preview', label: 'panels.preview' },
    { id: 'pathfinder', icon: 'pathfinder', label: 'panels.pathfinder' }
  ]
]

/** Paneles ya implementados; el resto muestra el aviso de «fase posterior». */
const WIRED = new Set([
  'navigator',
  'align',
  'gradient',
  'pathfinder',
  'preview',
  'stroke',
  'styles'
])

const open = ref<Entry | null>(null)
const root = ref<HTMLElement | null>(null)

const tabsFor = (e: Entry): PanelTab[] => [
  { id: e.id, label: e.label, empty: 'panels.emptyGeneric' }
]

// ---------- ventana flotante ----------
const DEFAULT_SIZE: Record<string, { w: number; h: number }> = {
  stroke: { w: 272, h: 250 },
  styles: { w: 272, h: 300 }
}
const FALLBACK_SIZE = { w: 240, h: 220 }

const viewport = (): { w: number; h: number } => ({ w: window.innerWidth, h: window.innerHeight })

function readSaved(): Record<string, Geom> {
  try {
    return parseGeoms(localStorage.getItem(FLOAT_KEY))
  } catch {
    return {}
  }
}
function save(id: string, g: Geom): void {
  try {
    localStorage.setItem(FLOAT_KEY, JSON.stringify({ ...readSaved(), [id]: g }))
  } catch {
    // Sin almacenamiento, la posición dura lo que dure la sesión.
  }
}

/** Posición y tamaño de la ventana abierta (relativos a la ventana de la aplicación). */
const geom = ref<Geom | null>(null)

/** Sitio inicial: pegado a la columna de iconos, a la altura de su borde superior. */
function defaultGeom(id: string): Geom {
  const size = DEFAULT_SIZE[id] ?? FALLBACK_SIZE
  const r = root.value?.getBoundingClientRect()
  return { x: (r?.left ?? viewport().w) - size.w, y: r?.top ?? 0, ...size }
}

watch(open, async (e) => {
  if (!e) {
    geom.value = null
    return
  }
  await nextTick()
  geom.value = fitGeom(readSaved()[e.id] ?? defaultGeom(e.id), viewport())
})

const GRIPS: { id: string; edges: Edges }[] = [
  { id: 'n', edges: { t: true } },
  { id: 's', edges: { b: true } },
  { id: 'w', edges: { l: true } },
  { id: 'e', edges: { r: true } },
  { id: 'nw', edges: { t: true, l: true } },
  { id: 'ne', edges: { t: true, r: true } },
  { id: 'sw', edges: { b: true, l: true } },
  { id: 'se', edges: { b: true, r: true } }
]

/** Arrastra la ventana (`'move'`) o la redimensiona desde los bordes indicados. */
function begin(e: PointerEvent, mode: 'move' | Edges): void {
  if (e.button !== 0 || !geom.value || !open.value) return
  const id = open.value.id
  const start = { ...geom.value }
  const ox = e.clientX
  const oy = e.clientY
  let started = mode !== 'move'
  const onMove = (ev: PointerEvent): void => {
    const dx = ev.clientX - ox
    const dy = ev.clientY - oy
    // Al mover, un clic suelto en la cabecera no debe desplazar nada.
    if (!started) {
      if (Math.hypot(dx, dy) < 3) return
      started = true
    }
    geom.value =
      mode === 'move'
        ? moveGeom(start, dx, dy, viewport())
        : resizeGeom(start, mode, dx, dy, viewport())
  }
  const onUp = (): void => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (started && geom.value) save(id, geom.value)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

/** Se arrastra desde la cabecera, salvo desde sus botones (menú, plegar). */
function onFloatDown(e: PointerEvent): void {
  const el = e.target as Element
  if (!el.closest('.pt-phead') || el.closest('.pt-phead__tools')) return
  e.preventDefault()
  begin(e, 'move')
}

/** Si la ventana de la aplicación se encoge, el panel vuelve a caber. */
function refit(): void {
  if (geom.value) geom.value = fitGeom(geom.value, viewport())
}

function outside(ev: PointerEvent): void {
  if (open.value && !root.value?.contains(ev.target as Node)) open.value = null
}

onMounted(() => {
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('resize', refit)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('resize', refit)
})
</script>

<template>
  <nav ref="root" class="pt-iconcol" :aria-label="t('dock.collapsed')">
    <template v-for="(group, gi) in GROUPS" :key="gi">
      <div v-if="gi > 0" class="pt-tooldiv" />
      <button
        v-for="entry in group"
        :key="entry.id"
        type="button"
        class="pt-iconbtn pt-iconbtn--28"
        :class="{ 'is-active': open?.id === entry.id }"
        :data-tip="t(entry.label)"
        :aria-label="t(entry.label)"
        @click="open = open?.id === entry.id ? null : entry"
      >
        <PtIcon :name="entry.icon" />
      </button>
    </template>
    <div
      v-if="open && geom"
      class="float"
      data-testid="float-panel"
      :style="{
        left: `${geom.x}px`,
        top: `${geom.y}px`,
        width: `${geom.w}px`,
        height: `${geom.h}px`
      }"
      @pointerdown="onFloatDown"
    >
      <Panel :key="open.id" :tabs="tabsFor(open)" :collapsible="false">
        <template v-if="WIRED.has(open.id)" #[open.id]>
          <NavigatorPanel v-if="open.id === 'navigator'" />
          <AlignPanel v-else-if="open.id === 'align'" />
          <GradientPanel v-else-if="open.id === 'gradient'" />
          <PathfinderPanel v-else-if="open.id === 'pathfinder'" />
          <PreviewPanel v-else-if="open.id === 'preview'" />
          <StrokePanel v-else-if="open.id === 'stroke'" />
          <StylesPanel v-else-if="open.id === 'styles'" />
        </template>
      </Panel>
      <i
        v-for="g in GRIPS"
        :key="g.id"
        class="grip"
        :class="`grip--${g.id}`"
        :data-grip="g.id"
        @pointerdown.stop.prevent="begin($event, g.edges)"
      />
    </div>
  </nav>
</template>

<style scoped>
.pt-iconcol {
  position: relative;
}
.float {
  position: fixed;
  display: flex;
  background: var(--bg-panel);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-popover);
  z-index: 20;
}
.float :deep(.pt-phead) {
  cursor: move;
}
.float :deep(.pt-ptab),
.float :deep(.pt-phead__tools button) {
  cursor: inherit;
}
/* Tiradores de tamaño: franjas finas sobre los bordes y cuadrados en las esquinas. */
.grip {
  position: absolute;
  z-index: 1;
}
.grip--n,
.grip--s {
  left: 8px;
  right: 8px;
  height: 6px;
  cursor: ns-resize;
}
.grip--w,
.grip--e {
  top: 8px;
  bottom: 8px;
  width: 6px;
  cursor: ew-resize;
}
.grip--n {
  top: -3px;
}
.grip--s {
  bottom: -3px;
}
.grip--w {
  left: -3px;
}
.grip--e {
  right: -3px;
}
.grip--nw,
.grip--ne,
.grip--sw,
.grip--se {
  width: 12px;
  height: 12px;
}
.grip--nw {
  top: -4px;
  left: -4px;
  cursor: nwse-resize;
}
.grip--se {
  bottom: -4px;
  right: -4px;
  cursor: nwse-resize;
}
.grip--ne {
  top: -4px;
  right: -4px;
  cursor: nesw-resize;
}
.grip--sw {
  bottom: -4px;
  left: -4px;
  cursor: nesw-resize;
}
</style>

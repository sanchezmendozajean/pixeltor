<script setup lang="ts">
// Selector de color (doble clic en relleno/contorno de la barra de herramientas): cuadrado
// saturación/brillo, barra de tono, modos RGB · HSB · HSL con deslizadores, hexadecimal y
// «Solo colores web», cuentagotas, pestaña de muestras del documento y colores recientes. Aceptar
// aplica el color; Cancelar lo descarta. Mismo diseño que el selector de Victoria.
import DialogClose from '@/components/DialogClose.vue'
import PtIcon from '@/components/PtIcon.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { activePalette, addSwatch, hexToColor, hslToRgb, rgbToHsl } from '@core/index'
import { hexToHsv, hexToRgba, hsvToHex, rgbaToHex } from '@/stores/colorUtil'
import { arrowStep, clamp01 } from '@/app/colorKeys'
import {
  closeColorDialog,
  colorDialog,
  recentColors,
  rememberColor,
  sampleScreenColor
} from '@/app/colorDialog'
import { useDocumentsStore } from '@/stores/documents'
import { t } from '@/i18n'

type Mode = 'RGB' | 'HSB' | 'HSL' | 'CMYK' | 'GRAY'
type Tab = 'color' | 'swatches'

const mode = ref<Mode>('RGB')
const tab = ref<Tab>('color')
/** Muestras agregadas desde el selector: cancelar deshace el color, no una muestra añadida a propósito. */
let addedSwatches: { r: number; g: number; b: number; a: number }[] = []
const justAdded = ref(false)
let addedTimer = 0
/** CMYK no se recupera de RGB (K se reparte con C, M e Y): tras teclearlo se conservan los valores escritos. */
const typedCmyk = ref<number[] | null>(null)
const webOnly = ref(false)
const hsv = ref({ h: 0, s: 0, v: 0 })
/** Alfa original: el selector sólo cambia el color. */
let alphaSuffix = ''
const root = ref<HTMLElement>()

/** Posición junto al elemento que lo abrió (dentro de la ventana). */
const pos = ref({ left: 0, top: 0, ready: false })
/** Último valor enviado a quien abrió el selector y posición del historial al abrir (para cancelar). */
let applied = ''
let startPos = 0
let changed = false

watch(colorDialog, async (req) => {
  pos.value = { left: 0, top: 0, ready: false }
  if (!req) return
  const full = rgbaToHex(hexToRgba(req.color))
  alphaSuffix = full.slice(7)
  changed = false
  addedSwatches = []
  justAdded.value = false
  typedCmyk.value = null
  sampling.value = false
  startPos = useDocumentsStore().session?.history.position ?? 0
  hsv.value = hexToHsv(full.slice(0, 7))
  // el redondeo HSV puede variar el hexadecimal: eso no cuenta como cambio del usuario
  applied = hex.value + alphaSuffix
  await nextTick()
  root.value?.focus()
  place(req.anchor)
})

function place(anchor: { left: number; top: number; right: number; bottom: number } | null): void {
  const el = root.value
  if (!el) return
  const { width: w, height: h } = el.getBoundingClientRect()
  const M = 8
  const vw = window.innerWidth
  const vh = window.innerHeight
  let left = anchor ? anchor.left : 56
  let top = anchor ? anchor.bottom + 6 : 56
  if (anchor && top + h > vh - M) top = anchor.top - h - 6
  if (left + w > vw - M) left = (anchor ? anchor.right : vw) - w
  pos.value = {
    left: Math.max(M, Math.min(left, vw - w - M)),
    top: Math.max(M, Math.min(top, vh - h - M)),
    ready: true
  }
}

const hex = computed(() => hsvToHex(hsv.value.h, hsv.value.s, hsv.value.v))
const rgb = computed(() => {
  const v = hexToRgba(hex.value)
  return { r: (v >>> 24) & 255, g: (v >>> 16) & 255, b: (v >>> 8) & 255 }
})
const hsl = computed(() => {
  const c = rgbToHsl({ ...rgb.value, a: 255 })
  return { h: Math.round(c.h), s: Math.round(c.s * 100), l: Math.round(c.l * 100) }
})
const webHex = computed(() => {
  const q = (n: number): number => Math.round(n / 51) * 51
  const to = (n: number): string => q(n).toString(16).padStart(2, '0')
  return `#${to(rgb.value.r)}${to(rgb.value.g)}${to(rgb.value.b)}`.toUpperCase()
})

function setHex(h: string): void {
  typedCmyk.value = null
  const full = rgbaToHex(hexToRgba(h)).slice(0, 7)
  const prev = hsv.value
  const n = hexToHsv(full)
  // en grises o negros el tono se conserva (no hay información de tono en el hexadecimal)
  hsv.value = { h: n.s === 0 || n.v === 0 ? prev.h : n.h, s: n.s, v: n.v }
  if (webOnly.value) snapWeb()
}
function snapWeb(): void {
  const n = hexToHsv(webHex.value)
  hsv.value = { h: n.s === 0 || n.v === 0 ? hsv.value.h : n.h, s: n.s, v: n.v }
}
watch(webOnly, (on) => on && snapWeb())

function setRgb(k: 'r' | 'g' | 'b', v: number): void {
  const c = { ...rgb.value, [k]: Math.min(255, Math.max(0, Math.round(v))) }
  setHex(`#${[c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, '0')).join('')}`)
}
function setHsb(k: 'h' | 's' | 'v', v: number): void {
  const max = k === 'h' ? 360 : 100
  const x = Math.min(max, Math.max(0, v))
  hsv.value = { ...hsv.value, [k]: k === 'h' ? x : x / 100 }
  if (webOnly.value) snapWeb()
}
function setHsl(k: 'h' | 's' | 'l', v: number): void {
  const c = { ...hsl.value, [k]: v }
  const o = hslToRgb(
    Math.min(360, Math.max(0, c.h)),
    Math.min(100, Math.max(0, c.s)) / 100,
    Math.min(100, Math.max(0, c.l)) / 100
  )
  setHex(`#${[o.r, o.g, o.b].map((x) => x.toString(16).padStart(2, '0')).join('')}`)
  if (k === 'h') hsv.value = { ...hsv.value, h: Math.min(360, Math.max(0, v)) }
}

/** Conversión simple RGB ↔ CMYK (0–100 por canal). */
function rgbToCmyk(r: number, g: number, b: number): number[] {
  const k = 1 - Math.max(r, g, b) / 255
  if (k >= 1) return [0, 0, 0, 100]
  const f = (x: number): number => Math.round(((1 - x / 255 - k) / (1 - k)) * 100)
  return [f(r), f(g), f(b), Math.round(k * 100)]
}
function cmykToRgb(
  c: number,
  m: number,
  y: number,
  k: number
): { r: number; g: number; b: number } {
  const f = (x: number): number => Math.round(255 * (1 - x / 100) * (1 - k / 100))
  return { r: f(c), g: f(m), b: f(y) }
}
const cmykHex = (v: number[]): string => {
  const o = cmykToRgb(v[0]!, v[1]!, v[2]!, v[3]!)
  return `#${[o.r, o.g, o.b].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}
function setCmyk(i: number, x: number): void {
  const v = [...(typedCmyk.value ?? rgbToCmyk(rgb.value.r, rgb.value.g, rgb.value.b))]
  v[i] = Math.min(100, Math.max(0, Math.round(x)))
  setHex(cmykHex(v))
  typedCmyk.value = v
}
/** Gris como porcentaje de negro (0 = blanco, 100 = negro). */
const grayK = computed(() => {
  const { r, g, b } = rgb.value
  return Math.round((1 - (0.299 * r + 0.587 * g + 0.114 * b) / 255) * 100)
})
function setGray(x: number): void {
  const v = Math.round(255 * (1 - Math.min(100, Math.max(0, x)) / 100))
  const h = v.toString(16).padStart(2, '0')
  setHex(`#${h}${h}${h}`)
}

interface Row {
  key: string
  label: string
  max: number
  value: number
  track: string
  set: (v: number) => void
}

const hueTrack = 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'
const docs = useDocumentsStore()
const rows = computed<Row[]>(() => {
  const { r, g, b } = rgb.value
  const css = (a: number, c: number, d: number) => `rgb(${a},${c},${d})`
  if (mode.value === 'RGB')
    return [
      {
        key: 'r',
        label: 'R',
        max: 255,
        value: r,
        track: `linear-gradient(90deg,${css(0, g, b)},${css(255, g, b)})`,
        set: (v) => setRgb('r', v)
      },
      {
        key: 'g',
        label: 'G',
        max: 255,
        value: g,
        track: `linear-gradient(90deg,${css(r, 0, b)},${css(r, 255, b)})`,
        set: (v) => setRgb('g', v)
      },
      {
        key: 'b',
        label: 'B',
        max: 255,
        value: b,
        track: `linear-gradient(90deg,${css(r, g, 0)},${css(r, g, 255)})`,
        set: (v) => setRgb('b', v)
      }
    ]
  if (mode.value === 'GRAY')
    return [
      {
        key: 'k',
        label: 'K',
        max: 100,
        value: grayK.value,
        track: 'linear-gradient(90deg,#fff,#000)',
        set: (x) => setGray(x)
      }
    ]
  if (mode.value === 'CMYK') {
    const v = typedCmyk.value ?? rgbToCmyk(r, g, b)
    return (['C', 'M', 'Y', 'K'] as const).map((label, i) => {
      const at = (x: number): string => {
        const w = [...v]
        w[i] = x
        return cmykHex(w)
      }
      return {
        key: label.toLowerCase(),
        label,
        max: 100,
        value: v[i]!,
        track: `linear-gradient(90deg,${at(0)},${at(100)})`,
        set: (x: number) => setCmyk(i, x)
      }
    })
  }
  if (mode.value === 'HSB') {
    const { h, s, v } = hsv.value
    return [
      {
        key: 'h',
        label: 'H',
        max: 360,
        value: Math.round(h),
        track: hueTrack,
        set: (x) => setHsb('h', x)
      },
      {
        key: 's',
        label: 'S',
        max: 100,
        value: Math.round(s * 100),
        track: `linear-gradient(90deg,${hsvToHex(h, 0, v)},${hsvToHex(h, 1, v)})`,
        set: (x) => setHsb('s', x)
      },
      {
        key: 'v',
        label: 'B',
        max: 100,
        value: Math.round(v * 100),
        track: `linear-gradient(90deg,#000,${hsvToHex(h, s, 1)})`,
        set: (x) => setHsb('v', x)
      }
    ]
  }
  const { h, s, l } = hsl.value
  const at = (hh: number, ss: number, ll: number): string => {
    const o = hslToRgb(hh, ss / 100, ll / 100)
    return css(o.r, o.g, o.b)
  }
  return [
    { key: 'h', label: 'H', max: 360, value: h, track: hueTrack, set: (x) => setHsl('h', x) },
    {
      key: 's',
      label: 'S',
      max: 100,
      value: s,
      track: `linear-gradient(90deg,${at(h, 0, l)},${at(h, 100, l)})`,
      set: (x) => setHsl('s', x)
    },
    {
      key: 'l',
      label: 'L',
      max: 100,
      value: l,
      track: `linear-gradient(90deg,#000,${at(h, s, 50)},#fff)`,
      set: (x) => setHsl('l', x)
    }
  ]
})

function drag(e: PointerEvent, apply: (x: number, y: number) => void): void {
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const move = (ev: PointerEvent): void => {
    const r = el.getBoundingClientRect()
    apply(
      Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))
    )
    if (webOnly.value) snapWeb()
  }
  move(e)
  el.onpointermove = move
  el.onpointerup = () => {
    el.onpointermove = null
    el.onpointerup = null
  }
}
const svDown = (e: PointerEvent): void =>
  drag(e, (x, y) => (hsv.value = { ...hsv.value, s: x, v: 1 - y }))
const hueDown = (e: PointerEvent): void =>
  drag(e, (_x, y) => (hsv.value = { ...hsv.value, h: y * 360 }))

function onHex(e: Event): void {
  const raw = (e.target as HTMLInputElement).value.trim().replace('#', '')
  if (/^[0-9a-fA-F]{6}$/.test(raw) || /^[0-9a-fA-F]{3}$/.test(raw)) setHex(raw)
  else (e.target as HTMLInputElement).value = hex.value.slice(1)
}
function onNum(r: Row, e: Event): void {
  const v = Number.parseFloat((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) r.set(v)
}

function svKey(e: KeyboardEvent): void {
  const a = arrowStep(e)
  if (!a) return
  hsv.value = { ...hsv.value, s: clamp01(hsv.value.s + a[0]), v: clamp01(hsv.value.v - a[1]) }
}
function hueKey(e: KeyboardEvent): void {
  const a = arrowStep(e)
  if (!a) return
  hsv.value = { ...hsv.value, h: Math.min(360, Math.max(0, hsv.value.h + (a[0] + a[1]) * 360)) }
}
const svText = computed(() =>
  t('color.saturationBrightness', {
    s: Math.round(hsv.value.s * 100),
    v: Math.round(hsv.value.v * 100)
  })
)

const hueColor = computed(() => hsvToHex(hsv.value.h, 1, 1))

// cada cambio se aplica al momento
watch(hex, (h) => {
  const req = colorDialog.value
  const out = h + alphaSuffix
  if (!req || out === applied) return
  applied = out
  changed = true
  req.onChange(out)
})

function accept(): void {
  const req = colorDialog.value
  if (!req) return
  if (changed) req.onEnd?.()
  rememberColor(hex.value)
  closeColorDialog()
}
/** Cancelar o Esc: se cierra la edición en vivo y se vuelve al estado de antes de abrir. */
function close(): void {
  const req = colorDialog.value
  if (!req) return
  const s = useDocumentsStore().session
  if (changed || addedSwatches.length) {
    req.onEnd?.()
    s?.history.goTo(startPos)
    // cancelar deshace el color, no las muestras que se agregaron a propósito
    if (s) for (const c of addedSwatches) addSwatch(s, c)
    req.onRevert?.()
  }
  closeColorDialog()
}

/** Agrega el color actual a las muestras del documento; el selector sigue abierto. */
function addToSwatches(): void {
  const s = useDocumentsStore().session
  if (!s) return
  const c = { ...rgb.value, a: 255 }
  if (!addedSwatches.some((x) => x.r === c.r && x.g === c.g && x.b === c.b)) {
    addSwatch(s, c)
    addedSwatches.push(c)
  }
  justAdded.value = true
  window.clearTimeout(addedTimer)
  addedTimer = window.setTimeout(() => (justAdded.value = false), 1500)
}

/** Muestras del documento y colores recientes: un clic toma ese color. */
const docSwatches = computed(() => {
  const s = useDocumentsStore()
  void s.rev
  return s.session ? [...activePalette(s.session).swatches] : []
})
const swatchHex = (c: { r: number; g: number; b: number }): string =>
  `#${[c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
function takeColor(h: string): void {
  const c = hexToColor(h.slice(0, 7))
  if (c) setHex(swatchHex(c))
}

// Cuentagotas: con él activo, un clic sobre el lienzo toma el color que muestra; Esc o un clic fuera lo apagan.
const sampling = ref(false)
function stopSampling(): void {
  sampling.value = false
  document.body.style.cursor = ''
  document.removeEventListener('pointerdown', onSampleDown, true)
  document.removeEventListener('keydown', onSampleKey, true)
}
function onSampleDown(e: PointerEvent): void {
  // el clic es del cuentagotas: ni el lienzo ni el fondo del selector lo ven
  e.preventDefault()
  e.stopPropagation()
  const c = sampleScreenColor(e.clientX, e.clientY)
  if (c) takeColor(c)
  stopSampling()
}
function onSampleKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  e.stopImmediatePropagation()
  stopSampling()
}
function toggleSampling(): void {
  if (sampling.value) return stopSampling()
  sampling.value = true
  document.body.style.cursor = 'crosshair'
  document.addEventListener('pointerdown', onSampleDown, true)
  document.addEventListener('keydown', onSampleKey, true)
}
watch(colorDialog, (req) => !req && stopSampling())
onBeforeUnmount(stopSampling)

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') close()
  else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
    // el campo que se edita confirma su valor (change) antes de aceptar
    ;(e.target as HTMLElement).blur()
    void nextTick(accept)
  } else return
  e.preventDefault()
  e.stopPropagation()
}
</script>

<template>
  <div v-if="colorDialog" class="pt-scrim host" @pointerdown.self="accept">
    <div
      ref="root"
      class="pt-dialog cp"
      :style="{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        visibility: pos.ready ? 'visible' : 'hidden'
      }"
      role="dialog"
      aria-modal="true"
      :aria-label="t('picker.title')"
      tabindex="-1"
      @keydown="onKey"
    >
      <div class="head">
        <PtIcon class="ico" name="paintColor" />
        <div class="title">{{ t('picker.title') }}</div>
        <DialogClose @click="close" />
      </div>
      <div class="tabs" role="tablist">
        <button
          v-for="id in ['color', 'swatches'] as const"
          :key="id"
          type="button"
          role="tab"
          class="tab"
          :class="{ 'is-active': tab === id }"
          :aria-selected="tab === id"
          :data-testid="`picker-tab-${id}`"
          @click="tab = id"
        >
          {{ t(id === 'color' ? 'picker.tabColor' : 'picker.tabSwatches') }}
        </button>
      </div>
      <div v-if="tab === 'color'" class="top">
        <div
          class="sv"
          role="slider"
          tabindex="0"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(hsv.s * 100)"
          :aria-valuetext="svText"
          :aria-label="t('color.saturationValue')"
          :style="{ backgroundColor: hueColor }"
          @keydown.stop="svKey"
          @pointerdown="svDown"
        >
          <i class="dot" :style="{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }" />
        </div>
        <div
          class="hue"
          role="slider"
          tabindex="0"
          aria-valuemin="0"
          aria-valuemax="360"
          :aria-valuenow="Math.round(hsv.h)"
          :aria-label="t('color.hue')"
          @keydown.stop="hueKey"
          @pointerdown="hueDown"
        >
          <i class="mark" :style="{ top: `${(hsv.h / 360) * 100}%` }" />
        </div>
        <div class="side">
          <label class="pt-check-label">
            <input v-model="webOnly" type="checkbox" />
            {{ t('picker.webOnly') }}
          </label>
          <div class="boxes">
            <div class="box">
              <button
                type="button"
                class="swatch"
                :style="{ background: webHex }"
                :aria-label="t('picker.web')"
                @click="setHex(webHex)"
              />
              <span>{{ t('picker.web') }}</span>
            </div>
            <div class="box">
              <span class="swatch" :style="{ background: hex }" />
              <span>{{ t('picker.real') }}</span>
            </div>
          </div>
        </div>
      </div>

      <div v-if="tab === 'color'" class="modes">
        <select
          v-model="mode"
          class="pt-select"
          data-testid="picker-model"
          :aria-label="t('picker.mode')"
          @change="typedCmyk = null"
        >
          <option value="RGB">RGB</option>
          <option value="HSB">HSB</option>
          <option value="HSL">HSL</option>
          <option value="CMYK">CMYK</option>
          <option value="GRAY">{{ t('picker.gray') }}</option>
        </select>
        <button
          type="button"
          class="pt-iconbtn pt-iconbtn--28"
          :class="{ 'is-active': sampling }"
          :data-tip="t('picker.eyedropper')"
          :aria-label="t('picker.eyedropper')"
          :aria-pressed="sampling"
          data-testid="picker-eyedropper"
          @click="toggleSampling"
        >
          <PtIcon name="eyedrop" />
        </button>
        <span class="pt-spacer" />
        <input
          class="pt-input hex"
          :value="hex.slice(1)"
          maxlength="7"
          :aria-label="t('color.hex')"
          @change="onHex"
        />
      </div>

      <div v-for="r in tab === 'color' ? rows : []" :key="`${mode}${r.key}`" class="row">
        <span class="lbl">{{ r.label }}</span>
        <input
          type="range"
          min="0"
          :max="r.max"
          step="1"
          :value="r.value"
          :style="{ '--track': r.track }"
          :aria-label="r.label"
          @input="onNum(r, $event)"
        />
        <input
          type="number"
          class="pt-input num"
          min="0"
          :max="r.max"
          :value="r.value"
          :aria-label="r.label"
          @change="onNum(r, $event)"
        />
      </div>

      <div v-if="tab === 'swatches'" class="lib" data-testid="picker-library">
        <div class="libhead">
          <span class="swatch current" :style="{ background: hex }" />
          <span class="cap">{{ hex.slice(1) }}</span>
        </div>
        <div class="libscroll">
          <span class="cap">{{ t('picker.tabSwatches') }}</span>
          <div v-if="docSwatches.length" class="chips" data-testid="picker-swatches">
            <button
              v-for="sw in docSwatches"
              :key="sw.id"
              type="button"
              class="chip"
              :style="{ background: swatchHex(sw.color) }"
              :aria-label="sw.name"
              :data-tip="sw.name"
              data-testid="picker-swatch"
              @click="takeColor(swatchHex(sw.color))"
            />
          </div>
          <span v-else class="empty">{{ t('picker.noSwatches') }}</span>
          <template v-if="recentColors.length">
            <span class="cap">{{ t('picker.recent') }}</span>
            <div class="chips" data-testid="picker-recents">
              <button
                v-for="(c, i) in recentColors"
                :key="`${c}${i}`"
                type="button"
                class="chip"
                :style="{ background: c }"
                :aria-label="c"
                :data-tip="c"
                data-testid="picker-recent"
                @click="takeColor(c)"
              />
            </div>
          </template>
        </div>
      </div>

      <div class="foot">
        <button
          type="button"
          class="pt-btn pt-btn--secondary add"
          :disabled="!docs.session"
          :data-tip="t('picker.addToSwatchesTip')"
          data-testid="picker-add-swatch"
          @click="addToSwatches"
        >
          <PtIcon :name="justAdded ? 'check' : 'swatches'" />
          {{ justAdded ? t('picker.addedToSwatches') : t('picker.addToSwatches') }}
        </button>
        <button
          type="button"
          class="pt-btn pt-btn--secondary"
          data-testid="picker-cancel"
          @click="close"
        >
          <PtIcon name="close" />
          {{ t('picker.cancel') }}
        </button>
        <button
          type="button"
          class="pt-btn pt-btn--primary"
          data-testid="picker-ok"
          @click="accept"
        >
          <PtIcon name="check" />
          {{ t('picker.accept') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.host {
  background: transparent;
}
.cp {
  position: fixed;
  width: 400px;
  padding: var(--space-4);
  gap: var(--space-3);
  outline: none;
}
.head {
  display: flex;
  align-items: center;
}
.head .pt-dialog__close {
  margin-right: calc(-1 * var(--space-2));
}
.head {
  gap: var(--space-3);
}
.ico {
  flex: none;
  color: var(--text-secondary);
}
.ico :deep(path) {
  fill: currentColor;
}
.title {
  font-weight: 600;
  font-size: var(--fs-md);
}
.tabs {
  display: flex;
  gap: 2px;
  margin-top: calc(-1 * var(--space-1));
  border-bottom: 1px solid var(--border);
}
.tab {
  margin: 0;
  padding: 5px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}
.tab:hover {
  color: var(--text-primary);
}
.tab.is-active {
  border-bottom-color: var(--accent);
  color: var(--text-primary);
}
.lib {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  /* tan alto como la pestaña de color, para que el selector no cambie de tamaño */
  height: 298px;
}
.libhead {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--space-3);
}
.libhead .current {
  width: 40px;
}
.libscroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-height: 0;
  overflow-y: auto;
  margin: -3px;
  padding: 3px;
}
.cap {
  color: var(--text-secondary);
  font-size: var(--fs-sm);
}
.empty {
  color: var(--text-secondary);
  font-size: var(--fs-sm);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}
.chip {
  flex: none;
  width: 18px;
  height: 18px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 2px;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
}
.chip:hover {
  box-shadow:
    inset 0 0 0 1px rgba(0, 0, 0, 0.35),
    0 0 0 1px var(--text-primary);
}
.chip:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: 1px;
}
.top {
  display: flex;
  gap: var(--space-3);
}
.sv {
  position: relative;
  width: 180px;
  height: 180px;
  flex: none;
  background-image:
    linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent);
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
  cursor: crosshair;
}
.dot {
  position: absolute;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}
.hue {
  position: relative;
  width: 16px;
  height: 180px;
  flex: none;
  background: linear-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
  cursor: pointer;
}
.mark {
  position: absolute;
  left: -3px;
  right: -3px;
  height: 4px;
  margin-top: -2px;
  border: 1px solid #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}
.side {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font-size: var(--fs-sm);
}
.boxes {
  display: flex;
  gap: var(--space-2);
}
.box {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: stretch;
  text-align: center;
  gap: 2px;
  color: var(--text-secondary);
}
.swatch {
  display: block;
  width: 100%;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
}
.modes {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.modes select {
  width: 100px;
}
.hex {
  width: 82px;
  text-align: right;
  font-family: var(--font-mono, monospace);
}
.row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.lbl {
  width: 12px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.num {
  width: 52px;
  text-align: right;
}
.row input[type='range'] {
  flex: 1;
  min-width: 0;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: var(--track);
}
.row input[type='range']::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid #000;
}
.foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
.foot .pt-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.foot .add {
  margin-right: auto;
}
</style>

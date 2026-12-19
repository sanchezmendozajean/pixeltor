<script setup lang="ts">
// Vista previa de la animación (specs/08): reproductor propio con zoom 1×–8× y fondo elegible.
// Va aparte de los visores: no cambia la imagen activa ni el visor; sin reproducir, muestra la
// imagen activa. El reloj acumula performance.now() y qué imagen toca lo decide `frameAt` (core).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Bitmap, composeImage, frameAt, playlist, type PxImage } from '@core/index'
import PtIcon from '@/components/PtIcon.vue'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'

const docs = useDocumentsStore()
const ui = useUiStore()

const canvas = ref<HTMLCanvasElement>()
const playing = ref(false)
/** 0 = ajustar al ancho del panel; si no, zoom entero. */
const zoom = ref(0)
const bg = ref<'checker' | 'dark' | 'light'>('checker')
const fps = ref(0)

let raf = 0
const mode = computed(() => {
  void docs.rev
  return docs.session?.doc.animation.loop ?? 'loop'
})

/** Lienzo de la animación: el mayor tamaño entre las imágenes (las menores se centran). */
const size = computed(() => {
  void docs.rev
  const imgs = docs.session?.doc.images ?? []
  return {
    w: Math.max(1, ...imgs.map((i) => i.width)),
    h: Math.max(1, ...imgs.map((i) => i.height))
  }
})

function draw(img: PxImage | undefined): void {
  const el = canvas.value
  const s = docs.session
  if (!el) return
  const ctx = el.getContext('2d')!
  ctx.clearRect(0, 0, el.width, el.height)
  if (!img || !s) return
  const bmp = new Bitmap(img.width, img.height)
  composeImage(img, s.rasters, bmp, undefined, { palettes: s.doc.palettes })
  const off = document.createElement('canvas')
  off.width = img.width
  off.height = img.height
  off
    .getContext('2d')!
    .putImageData(new ImageData(new Uint8ClampedArray(bmp.data), img.width, img.height), 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(
    off,
    Math.floor((el.width - img.width) / 2),
    Math.floor((el.height - img.height) / 2)
  )
}

function drawActive(): void {
  draw(docs.session?.image)
}

function stop(): void {
  cancelAnimationFrame(raf)
  playing.value = false
  fps.value = 0
  drawActive()
}

function play(): void {
  const s = docs.session
  if (!s) return
  const pl = playlist(s.doc.images)
  if (!pl.indices.length) return
  playing.value = true
  const tab = docs.activeId
  const t0 = performance.now()
  let shown = -1
  let frames = 0
  let fpsStart = t0
  const tick = (now: number): void => {
    if (docs.activeId !== tab || !docs.session) return stop() // cambió de documento
    const f = frameAt(pl.durations, mode.value, ui.speed, now - t0)
    if (f.pos !== shown) {
      shown = f.pos
      draw(docs.session.doc.images[pl.indices[f.pos]!])
      frames++
    }
    if (now - fpsStart >= 500) {
      fps.value = Math.round((frames * 1000) / (now - fpsStart))
      frames = 0
      fpsStart = now
    }
    if (f.done) return stop()
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}

function toggle(): void {
  if (playing.value) stop()
  else play()
}

function setLoop(e: Event): void {
  if (docs.session)
    docs.session.doc.animation.loop = (e.target as HTMLSelectElement).value as
      'loop' | 'pingpong' | 'once'
}

// al editar o cambiar de imagen/documento (sin reproducir) se refresca la imagen activa
watch(
  () => [docs.rev, docs.activeId, size.value.w, size.value.h],
  () => {
    if (playing.value && docs.session) return
    if (playing.value) stop()
    // el lienzo cambia de tamaño en el siguiente ciclo
    queueMicrotask(drawActive)
  },
  { flush: 'post', immediate: true }
)
watch(canvas, drawActive)
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <div class="prev">
    <div class="bar">
      <button
        type="button"
        class="pt-iconbtn"
        :aria-label="playing ? t('preview.stop') : t('preview.play')"
        :aria-pressed="playing"
        :class="{ 'is-on': playing }"
        @click="toggle"
      >
        <PtIcon :name="playing ? 'pause' : 'play'" />
      </button>
      <select class="pt-select mini" :value="mode" :aria-label="t('frames.loop.label')" @change="setLoop">
        <option value="loop">{{ t('frames.loop.loop') }}</option>
        <option value="pingpong">{{ t('frames.loop.pingpong') }}</option>
        <option value="once">{{ t('frames.loop.once') }}</option>
      </select>
      <select
        class="pt-select mini"
        :value="ui.speed"
        :aria-label="t('frames.speed')"
        @change="ui.speed = Number(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="v in [0.25, 0.5, 1, 2]" :key="v" :value="v">{{ v }}×</option>
      </select>
      <span v-if="playing" class="pt-mono pt-sec2">{{ fps }} fps</span>
    </div>
    <div class="bar">
      <select v-model.number="zoom" class="pt-select mini" :aria-label="t('preview.zoom')">
        <option :value="0">{{ t('preview.fit') }}</option>
        <option v-for="z in [1, 2, 3, 4, 6, 8]" :key="z" :value="z">{{ z }}×</option>
      </select>
      <select v-model="bg" class="pt-select mini" :aria-label="t('preview.background')">
        <option value="checker">{{ t('preview.bg.checker') }}</option>
        <option value="dark">{{ t('preview.bg.dark') }}</option>
        <option value="light">{{ t('preview.bg.light') }}</option>
      </select>
    </div>
    <div class="view pt-scroll">
      <canvas
        ref="canvas"
        :class="`bg-${bg}`"
        :width="size.w"
        :height="size.h"
        :style="
          zoom
            ? { width: `${size.w * zoom}px`, height: `${size.h * zoom}px` }
            : { width: '100%', aspectRatio: `${size.w} / ${size.h}` }
        "
        :aria-label="t('preview.label')"
        role="img"
      />
    </div>
  </div>
</template>

<style scoped>
.prev {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
}
.bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.view {
  max-height: 260px;
  overflow: auto;
  display: flex;
}
canvas {
  margin: auto;
  flex: none;
  max-width: none;
  image-rendering: pixelated;
}
.bg-checker {
  background: repeating-conic-gradient(var(--checker-a) 0 25%, var(--checker-b) 0 50%) 0 0/8px 8px;
}
.bg-dark {
  background: #000;
}
.bg-light {
  background: #fff;
}
</style>

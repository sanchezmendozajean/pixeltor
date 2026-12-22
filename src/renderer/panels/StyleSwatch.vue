<script setup lang="ts">
// Muestra de un estilo gráfico: el mismo rasterizador del lienzo sobre un cuadrado pequeño.
import { onMounted, ref, watch } from 'vue'
import { renderStyleSample, type GraphicStyle } from '@core/index'

const props = defineProps<{ style: GraphicStyle; size?: number }>()
const canvas = ref<HTMLCanvasElement | null>(null)

function draw(): void {
  const c = canvas.value
  if (!c) return
  const size = props.size ?? 32
  const bmp = renderStyleSample(props.style, size)
  c.width = bmp.width
  c.height = bmp.height
  c.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(bmp.data), bmp.width, bmp.height),
    0,
    0
  )
}

onMounted(draw)
watch(() => props.style, draw)
</script>

<template>
  <canvas ref="canvas" class="swatch" aria-hidden="true" />
</template>

<style scoped>
.swatch {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}
</style>

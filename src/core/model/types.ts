// Modelo de documento (specs/02). Solo el subconjunto de F1: sin formas ni efectos todavía.

import type { SavedViewers } from '../viewers/layout'

export type ID = string
export type RGBA = { r: number; g: number; b: number; a: number }

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'add'
  | 'subtract'
  | 'difference'

export const BLEND_MODES: readonly BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'add',
  'subtract',
  'difference'
]

import type { Shape } from './shapes'
import type { Palette } from '../palette/palette'
import type { GraphicStyle } from './styles'

/** Sección «Salida» común de los efectos (specs/06). */
export interface EffectOutput {
  alpha: 'keep' | 'threshold' | 'dither'
  threshold?: number
  /** Cuantiza los colores a esta paleta del documento. */
  quantizeToPalette?: ID
}

/** Efecto no destructivo de una forma o de una capa. */
export interface Effect {
  id: ID
  type: string
  enabled: boolean
  params: Record<string, number | string | boolean>
  output?: EffectOutput
}

export interface RasterRef {
  id: ID
  width: number
  height: number
}

/** Tipos de espejo de capa (specs/13). */
export type MirrorType = 'v' | 'h' | 'vh' | 'd45' | 'd135' | 'd45-135'

/**
 * Espejo de capa: refleja los píxeles (no las formas). `x`/`y` son el borde (entre dos píxeles) de los
 * ejes vertical/horizontal, o el píxel por cuyo centro pasan las diagonales.
 */
export interface LayerMirror {
  type: MirrorType
  enabled: boolean
  x: number
  y: number
}

export interface Layer {
  id: ID
  name: string
  visible: boolean
  locked: boolean
  lockAlpha: boolean
  opacity: number
  blendMode: BlendMode
  color: string
  raster: RasterRef
  /** [0] = forma inferior. */
  shapes: Shape[]
  effects: Effect[]
  /** Capa de grupo: compone sus miembros (las capas contiguas justo debajo) y les aplica su opacidad y modo. */
  isGroup?: boolean
  /** Grupo plegado en el panel Capas. */
  collapsed?: boolean
  /** Si es miembro de un grupo, el id de la capa de grupo (un solo nivel). */
  groupId?: ID
  /** Máscara de recorte: sólo se ve donde la capa base (la de debajo) tiene alfa. */
  clip?: boolean
  /** Espejo de píxeles de la capa; se conserva aunque esté desactivado. */
  mirror?: LayerMirror
}

/** Guía de la imagen: línea horizontal (`h`, posición y) o vertical (`v`, posición x), en px. */
export interface Guide {
  id: ID
  axis: 'h' | 'v'
  pos: number
}

export interface PxImage {
  id: ID
  name: string
  width: number
  height: number
  durationMs: number
  includeInAnimation: boolean
  layers: Layer[]
  guides?: Guide[]
}

export interface DocumentSettings {
  pixelGridMinZoom: number
  background: 'transparent' | RGBA
}

export interface PixeltorDocument {
  id: ID
  formatVersion: string
  name: string
  images: PxImage[]
  /** Paletas del documento; la primera es la activa del panel Muestras. */
  palettes?: Palette[]
  /** Estilos gráficos del documento (apariencia + efectos reutilizables). */
  styles?: GraphicStyle[]
  animation: { loop: 'loop' | 'pingpong' | 'once' }
  /** Disposición de visores y ajustes de cada uno (opcional). */
  viewers?: SavedViewers
  settings: DocumentSettings
  metadata: { createdAt: string; modifiedAt: string; app: string }
}

export const MAX_SIZE = 2048
export const MAX_LAYERS = 256

// Estilos gráficos (specs/05): una apariencia con sus efectos, opacidad y modo de fusión guardada en
// el documento para reutilizarla. Un estilo es una copia independiente: aplicarlo no enlaza la forma
// con él (editar o borrar el estilo no cambia las formas que ya lo recibieron).

import type { Appearance, Shape } from './shapes'
import { newId } from './ids'
import { BLEND_MODES, type BlendMode, type Effect, type ID } from './types'

export interface GraphicStyle {
  id: ID
  name: string
  appearance: Appearance
  effects: Effect[]
  opacity: number
  blendMode: BlendMode
}

export const MAX_STYLES = 256
export const MAX_STYLE_NAME = 64

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** Primera forma que no es un grupo (la que da su apariencia a un grupo), o null. */
export function firstLeaf(sh: Shape): Shape | null {
  if (sh.kind !== 'group') return sh
  for (const c of sh.children) {
    const l = firstLeaf(c)
    if (l) return l
  }
  return null
}

/** Identificadores nuevos para los atributos y los efectos, y la pila reescrita para seguirlos. */
function reIdAppearance(ap: Appearance, effects: Effect[]): void {
  const map = new Map<ID, ID>()
  for (const a of [...ap.fills, ...ap.strokes]) {
    const id = newId()
    map.set(a.id, id)
    a.id = id
  }
  ap.stack = ap.stack.map((id) => map.get(id)).filter((id): id is ID => !!id)
  for (const e of effects) e.id = newId()
}

export function makeStyle(name: string, from: Shape): GraphicStyle {
  const st: GraphicStyle = {
    id: newId(),
    name: name.trim().slice(0, MAX_STYLE_NAME) || 'Estilo',
    appearance: clone(from.appearance),
    effects: clone(from.effects ?? []),
    opacity: from.opacity,
    blendMode: from.blendMode
  }
  reIdAppearance(st.appearance, st.effects)
  return st
}

/** Sustituye apariencia, efectos, opacidad y modo de la forma por una copia del estilo. */
export function applyStyleToShape(sh: Shape, style: GraphicStyle): void {
  const ap = clone(style.appearance)
  const fx = clone(style.effects)
  reIdAppearance(ap, fx)
  sh.appearance = ap
  if (fx.length) sh.effects = fx
  else delete sh.effects
  sh.opacity = style.opacity
  sh.blendMode = style.blendMode
}

/**
 * Valida los estilos leídos de un archivo: descarta los que no tienen la forma esperada y repara
 * lo reparable (nombre, opacidad, modo de fusión, pila de atributos).
 */
export function sanitizeStyles(raw: unknown): GraphicStyle[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const out: GraphicStyle[] = []
  for (const r of raw.slice(0, MAX_STYLES)) {
    const s = r as Partial<GraphicStyle> | null
    const ap = s?.appearance
    if (
      !s ||
      typeof s.id !== 'string' ||
      seen.has(s.id) ||
      !ap ||
      !Array.isArray(ap.fills) ||
      !Array.isArray(ap.strokes) ||
      !Array.isArray(ap.stack)
    )
      continue
    seen.add(s.id)
    const ids = new Set([...ap.fills, ...ap.strokes].map((a) => a.id))
    out.push({
      id: s.id,
      name: (typeof s.name === 'string' ? s.name : '').trim().slice(0, MAX_STYLE_NAME) || 'Estilo',
      appearance: { ...ap, stack: ap.stack.filter((id) => ids.has(id)) },
      effects: Array.isArray(s.effects) ? s.effects : [],
      opacity: Math.min(1, Math.max(0, Number.isFinite(s.opacity) ? s.opacity! : 1)),
      blendMode: BLEND_MODES.includes(s.blendMode as BlendMode) ? s.blendMode! : 'normal'
    })
  }
  return out.length ? out : undefined
}

export const cloneStyle = (s: GraphicStyle): GraphicStyle => clone(s)

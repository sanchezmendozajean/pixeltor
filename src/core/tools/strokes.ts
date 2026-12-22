// Edición de los parámetros de contorno de una o varias formas (panel Contorno, specs/05).
// Cada forma aporta un contorno: el indicado (si lo tiene) o, si no, el de más arriba de su pila.

import type { Shape, Stroke } from '../model/shapes'
import type { ID } from '../model/types'
import type { DocumentSession } from '../session'
import { findShape } from './shapes'

export type StrokePatch = Partial<
  Pick<Stroke, 'width' | 'align' | 'cap' | 'join' | 'miterLimit' | 'pixelPerfect' | 'offset'>
>

export const STROKE_LIMITS = {
  width: { min: 1, max: 64 },
  offset: { min: 0, max: 64 },
  miterLimit: { min: 1, max: 20 }
} as const

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/** Contorno que edita el panel para la forma: el pedido, o el más alto de la pila. */
export function targetStroke(sh: Shape, strokeId?: ID): Stroke | null {
  const strokes = sh.appearance.strokes
  const wanted = strokeId ? strokes.find((x) => x.id === strokeId) : undefined
  if (wanted) return wanted
  for (let i = sh.appearance.stack.length - 1; i >= 0; i--) {
    const st = strokes.find((x) => x.id === sh.appearance.stack[i])
    if (st) return st
  }
  return null
}

/** Contornos a editar: uno por forma sin grupos, en capas no bloqueadas. */
export function strokeTargets(s: DocumentSession, ids: ID[], strokeId?: ID): Stroke[] {
  const out: Stroke[] = []
  const walk = (sh: Shape): void => {
    if (sh.kind === 'group') return sh.children.forEach(walk)
    const st = targetStroke(sh, strokeId)
    if (st) out.push(st)
  }
  for (const id of ids) {
    const f = findShape(s, id)
    if (f && !f.layer.locked) walk(f.shape)
  }
  return out
}

/** Valores válidos: enteros acotados para grosor y desplazamiento, decimal acotado para el ángulo. */
export function normalizeStrokePatch(patch: StrokePatch): StrokePatch {
  const out: StrokePatch = { ...patch }
  const L = STROKE_LIMITS
  if (out.width !== undefined) out.width = clamp(Math.round(out.width), L.width.min, L.width.max)
  if (out.offset !== undefined)
    out.offset = clamp(Math.round(out.offset), L.offset.min, L.offset.max)
  if (out.miterLimit !== undefined)
    out.miterLimit = clamp(out.miterLimit, L.miterLimit.min, L.miterLimit.max)
  for (const k of Object.keys(out) as (keyof StrokePatch)[])
    if (typeof out[k] === 'number' && !Number.isFinite(out[k] as number)) delete out[k]
  return out
}

/** Aplica los cambios a los contornos; false si ninguno cambia. Los ajustes seguidos se funden. */
export function setStrokeProps(
  s: DocumentSession,
  ids: ID[],
  patch: StrokePatch,
  strokeId?: ID
): boolean {
  const p = normalizeStrokePatch(patch)
  const keys = Object.keys(p) as (keyof StrokePatch)[]
  const changing = strokeTargets(s, ids, strokeId).filter((st) =>
    keys.some((k) => st[k] !== p[k])
  )
  if (!changing.length) return false
  const tx = s.begin('Contorno', `stroke:${keys.join(',')}`)
  for (const st of changing) Object.assign(st, p)
  return tx.commit({ model: true })
}

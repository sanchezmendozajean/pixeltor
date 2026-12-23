// Guías y ajuste (snapping) al mover formas (specs/05): lienzo, guías y bordes/centros de otras
// formas (guías inteligentes). Los desplazamientos resultantes son enteros.

import { newId } from '../model/ids'
import type { Shape } from '../model/shapes'
import type { Guide, ID } from '../model/types'
import type { DocumentSession } from '../session'
import type { Bounds } from './align'
import { apply } from '../geometry/geometry'
import { shapesBox } from './paths'

export interface SnapOptions {
  canvas: boolean
  objects: boolean
  guides: boolean
}

export interface SnapLine {
  /** `v` = línea vertical en x = pos; `h` = línea horizontal en y = pos. */
  axis: 'v' | 'h'
  pos: number
  /** Tramo dibujado sobre el otro eje. */
  from: number
  to: number
  kind: 'canvas' | 'object' | 'guide'
}

/** Opciones para ajustar un punto (ancla) en vez de una caja. */
export interface SnapPointOptions {
  /** Paso del ajuste (por defecto 1 px); las anclas viven en una rejilla de 0,5 px. */
  step?: number
  /** Anclas de otros trazados y de la propia forma como objetivos de las guías inteligentes. */
  anchors?: boolean
  /** Puntos propios extra (p. ej. las demás anclas del trazado que se edita). */
  points?: { x: number; y: number }[]
  /**
   * El punto puede cambiar de fase (línea ↔ centro de píxel) para quedar sobre una guía: un ancla en
   * una arista no podría alcanzarla de otro modo. El desplazamiento hacia una guía no se redondea.
   */
  phaseFree?: boolean
}

export interface SnapResult {
  dx: number
  dy: number
  lines: SnapLine[]
}

interface Target {
  pos: number
  kind: SnapLine['kind']
  /** Tramo del objeto objetivo en el otro eje (para dibujar la línea). */
  span?: [number, number]
}

const PRIORITY: Record<SnapLine['kind'], number> = { guide: 0, canvas: 1, object: 2 }

function collectTargets(
  s: DocumentSession,
  exclude: Set<ID>,
  opt: SnapOptions,
  extra?: SnapPointOptions
): { xs: Target[]; ys: Target[] } {
  const xs: Target[] = []
  const ys: Target[] = []
  const { width: w, height: h } = s.image
  if (opt.canvas) {
    for (const x of [0, w / 2, w]) xs.push({ pos: x, kind: 'canvas', span: [0, h] })
    for (const y of [0, h / 2, h]) ys.push({ pos: y, kind: 'canvas', span: [0, w] })
  }
  if (opt.guides)
    for (const g of s.image.guides ?? [])
      (g.axis === 'v' ? xs : ys).push({ pos: g.pos, kind: 'guide' })
  if (opt.objects) {
    const visit = (list: Shape[]): void => {
      for (const sh of list) {
        if (sh.kind === 'group') visit(sh.children)
        if (exclude.has(sh.id) || !sh.visible) continue
        // los grupos cuentan como una unidad; sus hijos también por si se está aislando
        // caja geométrica (la de los tiradores): un contorno invisible no cuenta como borde
        if (extra?.anchors && sh.kind === 'path')
          for (const sp of sh.subpaths)
            for (const a of sp.anchors) {
              const q = apply(sh.transform, a.p)
              xs.push({ pos: q.x, kind: 'object', span: [q.y, q.y] })
              ys.push({ pos: q.y, kind: 'object', span: [q.x, q.x] })
            }
        const b = shapesBox(s, [sh.id])
        if (!b) continue
        for (const x of [b.x, b.x + b.w / 2, b.x + b.w])
          xs.push({ pos: x, kind: 'object', span: [b.y, b.y + b.h] })
        for (const y of [b.y, b.y + b.h / 2, b.y + b.h])
          ys.push({ pos: y, kind: 'object', span: [b.x, b.x + b.w] })
      }
    }
    for (const layer of s.image.layers) if (layer.visible) visit(layer.shapes)
    for (const q of extra?.points ?? []) {
      xs.push({ pos: q.x, kind: 'object', span: [q.y, q.y] })
      ys.push({ pos: q.y, kind: 'object', span: [q.x, q.x] })
    }
  }
  return { xs, ys }
}

/**
 * Referencias de la forma que se mueve en un eje: borde menor, centro y borde mayor. Las guías van
 * por el centro de los píxeles, así que frente a ellas el borde de una caja cuenta por el centro de
 * su píxel de borde (media casilla hacia dentro). Un punto (ancla) no tiene bordes.
 */
interface Ref {
  v: number
  side: -1 | 0 | 1
}
const refsOf = (start: number, size: number): Ref[] =>
  size === 0
    ? [{ v: start, side: 0 }]
    : [
        { v: start, side: -1 },
        { v: start + size / 2, side: 0 },
        { v: start + size, side: 1 }
      ]
/**
 * Posición de la referencia frente a un objetivo de ese tipo; null si no puede coincidir (un centro
 * o un punto que no cae en el centro de un píxel nunca queda sobre una guía).
 */
function refAt(r: Ref, kind: SnapLine['kind'], free = false): number | null {
  if (kind !== 'guide' || (free && r.side === 0)) return r.v
  if (r.side !== 0) return r.v - r.side * 0.5
  return Math.abs(r.v - Math.floor(r.v) - 0.5) < 1e-6 ? r.v : null
}

function best(refs: Ref[], targets: Target[], radius: number, step = 1, free = false): number {
  let bestD = Infinity
  let bestPrio = Infinity
  let delta = 0
  for (const ref of refs)
    for (const t of targets) {
      const at = refAt(ref, t.kind, free)
      if (at === null) continue
      const d = t.pos - at
      if (Math.abs(d) > radius) continue
      const prio = PRIORITY[t.kind]
      // gana el más cercano; a igual distancia, guías y lienzo antes que objetos
      if (Math.abs(d) < bestD - 1e-9 || (Math.abs(d) <= bestD + 1e-9 && prio < bestPrio)) {
        bestD = Math.abs(d)
        bestPrio = prio
        delta = d
      }
    }
  if (bestD === Infinity) return 0
  // un punto que salta de fase para alcanzar una guía queda a medio píxel de la rejilla de entrada
  return free && bestPrio === PRIORITY.guide ? delta : Math.round(delta / step) * step
}

/**
 * Ajusta el desplazamiento de `moving` (límites ya desplazados) a los objetivos cercanos.
 * `radius` en px de imagen (p. ej. 4 / zoom). Devuelve el ajuste a SUMAR y las líneas a mostrar.
 */
export function computeSnap(
  s: DocumentSession,
  moving: Bounds,
  exclude: ID[],
  opt: SnapOptions,
  radius: number,
  extra?: SnapPointOptions
): SnapResult {
  const { xs, ys } = collectTargets(s, new Set(exclude), opt, extra)
  const rx = refsOf(moving.x, moving.w)
  const ry = refsOf(moving.y, moving.h)
  const free = !!extra?.phaseFree
  const dx = best(rx, xs, radius, extra?.step, free)
  const dy = best(ry, ys, radius, extra?.step, free)
  const lines: SnapLine[] = []
  const b = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h }
  for (const r of refsOf(b.x, b.w))
    for (const t of xs)
      if (Math.abs(t.pos - (refAt(r, t.kind, free) ?? Infinity)) <= 0.5)
        lines.push({
          axis: 'v',
          pos: t.pos,
          from: Math.min(b.y, t.span?.[0] ?? b.y),
          to: Math.max(b.y + b.h, t.span?.[1] ?? b.y + b.h),
          kind: t.kind
        })
  for (const r of refsOf(b.y, b.h))
    for (const t of ys)
      if (Math.abs(t.pos - (refAt(r, t.kind, free) ?? Infinity)) <= 0.5)
        lines.push({
          axis: 'h',
          pos: t.pos,
          from: Math.min(b.x, t.span?.[0] ?? b.x),
          to: Math.max(b.x + b.w, t.span?.[1] ?? b.x + b.w),
          kind: t.kind
        })
  return { dx, dy, lines }
}

// ---------- Guías ----------

/**
 * Posición de una guía que pasa por `v` (en imagen): el centro del píxel que lo contiene. Las guías
 * van por el centro de los píxeles, como las anclas y los tiradores de la caja.
 */
export function guideCenter(v: number): number {
  return Math.floor(v + 1e-9) + 0.5
}

export function addGuide(
  s: DocumentSession,
  axis: 'h' | 'v',
  pos: number,
  label = 'Crear guía'
): ID {
  const tx = s.begin(label)
  const g: Guide = { id: newId(), axis, pos: guideCenter(pos) }
  ;(s.image.guides ??= []).push(g)
  tx.commit({ model: true })
  return g.id
}

export function removeGuide(s: DocumentSession, id: ID): boolean {
  const list = s.image.guides ?? []
  if (!list.some((g) => g.id === id)) return false
  const tx = s.begin('Eliminar guía')
  s.image.guides = list.filter((g) => g.id !== id)
  tx.commit({ model: true })
  return true
}

/** Arrastre de una guía: se ve en vivo y el paso de historial se crea al soltar. */
export class GuideDrag {
  private readonly tx
  private changed = false

  constructor(
    private readonly s: DocumentSession,
    readonly id: ID,
    label = 'Mover guía'
  ) {
    this.tx = s.begin(label)
  }

  /** Crea una guía nueva y la deja en arrastre: el paso «Crear guía» se registra al soltar. */
  static create(s: DocumentSession, axis: 'h' | 'v', pos: number): GuideDrag {
    const drag = new GuideDrag(s, newId(), 'Crear guía')
    drag.changed = true
    ;(s.image.guides ??= []).push({ id: drag.id, axis, pos: guideCenter(pos) })
    s.emit({ imageId: s.activeImageId, dirty: null, structure: true, layerIds: [] })
    return drag
  }

  moveTo(pos: number): void {
    const g = this.s.image.guides?.find((x) => x.id === this.id)
    if (!g) return
    if (g.pos !== guideCenter(pos)) this.changed = true
    g.pos = guideCenter(pos)
    this.s.emit({ imageId: this.s.activeImageId, dirty: null, structure: true, layerIds: [] })
  }

  /** Confirma; si `remove`, la guía se elimina (se arrastró de vuelta a la regla). */
  end(remove = false): boolean {
    if (remove) this.s.image.guides = (this.s.image.guides ?? []).filter((g) => g.id !== this.id)
    // un clic sin mover no deja un paso de historial vacío
    return this.tx.commit({ model: remove || this.changed })
  }
}

// ---------- Posición de una guía por expresión ----------

/**
 * Evalúa una posición de guía: números, `%` (porcentaje del tamaño de la imagen en ese eje), `px`
 * opcional, + - * / y paréntesis. «100% - 10» = el borde menos 10 px. El resultado se redondea a
 * entero. Devuelve null si la expresión no es válida.
 */
export function evalGuideExpr(text: string, size: number): number | null {
  return evalExpr(text, size)
}

/** Como `evalGuideExpr`, pero el `%` solo es válido si se da `percentOf` (campos numéricos de los paneles). */
export function evalExpr(text: string, percentOf?: number): number | null {
  const src = text.trim().toLowerCase().replace(/,/g, '.')
  if (!src) return null
  let i = 0
  const ws = (): void => {
    while (src[i] === ' ') i++
  }
  const number = (): number | null => {
    const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i))
    if (!m) return null
    i += m[0].length
    let v = Number.parseFloat(m[0])
    ws()
    if (src[i] === '%') {
      i++
      if (percentOf === undefined) return null
      v = (v * percentOf) / 100
    } else if (src.startsWith('px', i)) i += 2
    return v
  }
  const primary = (): number | null => {
    ws()
    if (src[i] === '(') {
      i++
      const v = sum()
      ws()
      if (v === null || src[i] !== ')') return null
      i++
      return v
    }
    if (src[i] === '-' || src[i] === '+') {
      const neg = src[i] === '-'
      i++
      const v = primary()
      return v === null ? null : neg ? -v : v
    }
    return number()
  }
  const product = (): number | null => {
    let v = primary()
    for (;;) {
      ws()
      const op = src[i]
      if (v === null || (op !== '*' && op !== '/')) return v
      i++
      const r = primary()
      if (r === null) return null
      v = op === '*' ? v * r : v / r
    }
  }
  function sum(): number | null {
    let v = product()
    for (;;) {
      ws()
      const op = src[i]
      if (v === null || (op !== '+' && op !== '-')) return v
      i++
      const r = product()
      if (r === null) return null
      v = op === '+' ? v + r : v - r
    }
  }
  const v = sum()
  ws()
  if (v === null || i !== src.length || !Number.isFinite(v)) return null
  return Math.round(v)
}

/** Coloca la guía en el centro del píxel `pos` (índice entero) como un único paso de historial. */
export function setGuidePos(s: DocumentSession, id: ID, pos: number): boolean {
  const g = s.image.guides?.find((x) => x.id === id)
  // «100 %» es el borde derecho/inferior: la guía va por el centro del último píxel
  const size = g?.axis === 'v' ? s.image.width : s.image.height
  const p = guideCenter(Math.min(Math.round(pos), size - 1))
  if (!g || g.pos === p) return false
  const tx = s.begin('Mover guía')
  g.pos = p
  s.emit({ imageId: s.activeImageId, dirty: null, structure: true, layerIds: [] })
  return tx.commit({ model: true })
}

/**
 * Vista previa de la posición de una guía (diálogo de posición): la mueve sin dejar paso de
 * historial. Con `pos` null devuelve la guía a `original`. Al confirmar hay que restaurar primero
 * la posición original y luego llamar a `setGuidePos`, para que el cambio quede en el historial.
 */
export function previewGuidePos(
  s: DocumentSession,
  id: ID,
  pos: number | null,
  original: number
): void {
  const g = s.image.guides?.find((x) => x.id === id)
  if (!g) return
  const size = g.axis === 'v' ? s.image.width : s.image.height
  const p = pos === null ? original : guideCenter(Math.min(Math.round(pos), size - 1))
  if (g.pos === p) return
  g.pos = p
  s.emit({ imageId: s.activeImageId, dirty: null, structure: true, layerIds: [] })
}

/** Crea una guía igual que `id` en el píxel `pos` (índice), conservando la original. */
export function duplicateGuide(s: DocumentSession, id: ID, pos: number): ID | null {
  const g = s.image.guides?.find((x) => x.id === id)
  if (!g) return null
  const size = g.axis === 'v' ? s.image.width : s.image.height
  return addGuide(s, g.axis, Math.min(Math.round(pos), size - 1), 'Duplicar guía')
}

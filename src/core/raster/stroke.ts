// Contornos: Bresenham pixel-perfect para 1 px y polígono de contorno para el resto (specs/03 §3).

import type { Vec2 } from '../model/shapes'
import { linePoints, pixelPerfect } from './draw'
import { type Coverage, emptyCoverage, fillPolygons } from './scan'

export interface Polyline {
  pts: Vec2[]
  closed: boolean
  /**
   * Solo para rellenos: lado del relleno respecto al sentido del recorrido (+1 = a la izquierda en
   * (-dy, dx), -1 = a la derecha). Un tramo que cae justo sobre la rejilla pinta el píxel de ese lado.
   */
  inward?: 1 | -1
}

export interface StrokeGeom {
  cap: 'butt' | 'round' | 'square'
  join: 'miter' | 'round' | 'bevel'
  miterLimit: number
}

function dedupe(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (const p of pts) {
    const l = out[out.length - 1]
    if (!l || Math.abs(l.x - p.x) > 1e-9 || Math.abs(l.y - p.y) > 1e-9) out.push(p)
  }
  return out
}

const EPS = 1e-9

/**
 * Píxeles de un segmento con la regla «un píxel por columna (o por fila)»: en un tramo más
 * horizontal que vertical se pinta, en cada columna cuyo centro cae en el tramo, el píxel que
 * contiene a la curva en ese centro; en uno más vertical, lo mismo por filas. La regla es local y
 * no depende del orden ni del sentido del recorrido, así que cortar un trazado no cambia los
 * píxeles del resto. `extA`/`extB` prolongan medio píxel el extremo (extremos libres de un trazado
 * abierto, para que el último píxel sea el mismo que si el trazado siguiera).
 */
function sweepSegment(
  a: Vec2,
  b: Vec2,
  extA: boolean,
  extB: boolean,
  push: (x: number, y: number) => void,
  inward = 0
): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  // se opera en el eje principal (u) y se deshace al pintar
  const u0 = horizontal ? a.x : a.y
  const v0 = horizontal ? a.y : a.x
  const du = horizontal ? dx : dy
  const dv = horizontal ? dy : dx
  if (Math.abs(du) < EPS) return
  const s = Math.sign(du)
  const us = u0 - (extA ? 0.5 * s : 0)
  const ue = u0 + du + (extB ? 0.5 * s : 0)
  // Con `inward` (±1 = orientación del trazado), un tramo que cae justo sobre una línea de la
  // rejilla pinta el píxel del lado interior y no el de abajo/derecha.
  // normal interior (-dy, dx)·inward, en la componente del eje secundario
  const side = (horizontal ? dx : -dy) * inward
  const tie = inward === 0 ? 0 : Math.sign(side)
  const emit = (c: number): void => {
    const v = v0 + dv * ((c + 0.5 - u0) / du)
    const near = Math.round(v)
    const f =
      tie !== 0 && Math.abs(v - near) < EPS ? (tie > 0 ? near : near - 1) : Math.floor(v + EPS)
    if (horizontal) push(c, f)
    else push(f, c)
  }
  if (s > 0) for (let c = Math.ceil(us - 0.5 - EPS); c <= Math.floor(ue - 0.5 + EPS); c++) emit(c)
  else for (let c = Math.floor(us - 0.5 + EPS); c >= Math.ceil(ue - 0.5 - EPS); c--) emit(c)
}

/** Contorno de 1 px sobre los vértices (ver `sweepSegment`); pixel-perfect limpia las escaleras. */
export function thinStroke(lines: Polyline[], perfect: boolean, w: number, h: number): Coverage {
  const cov = emptyCoverage(w, h)
  for (const l of lines) {
    const inward = l.inward ?? 0
    const pts = dedupe(l.pts)
    if (l.closed && pts.length > 1) {
      const f = pts[0]!
      const e = pts[pts.length - 1]!
      if (Math.abs(f.x - e.x) > 1e-9 || Math.abs(f.y - e.y) > 1e-9) pts.push(f)
    }
    // Se parte la polilínea en las esquinas marcadas (giro > 45°) para que pixel-perfect no las
    // recorte: solo debe limpiar las escaleras de los tramos suaves (curvas, diagonales).
    const runs: Vec2[][] = [[]]
    for (let i = 0; i < pts.length; i++) {
      runs[runs.length - 1]!.push(pts[i]!)
      const p = pts[i - 1]
      const c = pts[i]!
      const n = pts[i + 1]
      if (p && n) {
        const ax = c.x - p.x
        const ay = c.y - p.y
        const bx = n.x - c.x
        const by = n.y - c.y
        const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))
        if (cos < 0.7) runs.push([c])
      }
    }
    runs.forEach((run, ri) => {
      let seq: [number, number][] = []
      // Une cada píxel con el anterior; si no son vecinos (cambio de eje principal) rellena el hueco.
      const push = (x: number, y: number): void => {
        const last = seq[seq.length - 1]
        if (!last) seq.push([x, y])
        else if (last[0] === x && last[1] === y) return
        else if (Math.abs(last[0] - x) <= 1 && Math.abs(last[1] - y) <= 1) seq.push([x, y])
        else for (const q of linePoints(last[0], last[1], x, y).slice(1)) seq.push(q)
      }
      const open = !l.closed
      const first = ri === 0
      const last = ri === runs.length - 1
      // los extremos de la ejecución que no son extremos libres caen en una esquina: su píxel es el del vértice
      const vertex = (v: Vec2): void => {
        const onGrid = (n: number): boolean => Math.abs(n - Math.round(n)) < EPS
        if (inward !== 0 && (onGrid(v.x) || onGrid(v.y))) return
        push(Math.floor(v.x), Math.floor(v.y))
      }
      if (!(open && first)) vertex(run[0]!)
      for (let i = 0; i + 1 < run.length; i++)
        sweepSegment(
          run[i]!,
          run[i + 1]!,
          open && first && i === 0,
          open && last && i + 2 === run.length,
          push,
          inward
        )
      const tail = run[run.length - 1]!
      if (!(open && last) || run.length === 1) vertex(tail)
      if (perfect) seq = pixelPerfect(seq)
      for (const [x, y] of seq) if (x >= 0 && y >= 0 && x < w && y < h) cov[y * w + x] = 255
    })
  }
  return cov
}

function circle(c: Vec2, r0: number): Vec2[] {
  // Un pelo menos que el radio: con un ancla en el centro de un píxel, el vértice del polígono cae
  // justo sobre el centro del píxel vecino y lo marcaba, dejando un píxel de más en el extremo.
  const r = Math.max(0, r0 - 1e-3)
  const n = Math.max(8, Math.ceil(r0 * 6))
  const out: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    out.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r })
  }
  return out
}

/** Normaliza la orientación a positiva para que la unión con `nonzero` no se anule. */
function orient(poly: Vec2[]): Vec2[] {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    area += a.x * b.y - b.x * a.y
  }
  return area < 0 ? poly.slice().reverse() : poly
}

/** Polígonos cuya unión es el contorno centrado de ancho `width`. */
export function strokePolygons(lines: Polyline[], width: number, g: StrokeGeom): Vec2[][] {
  const hw = width / 2
  const polys: Vec2[][] = []
  for (const l of lines) {
    const pts = dedupe(l.pts)
    if (l.closed && pts.length > 1) {
      const f = pts[0]!
      const e = pts[pts.length - 1]!
      if (Math.abs(f.x - e.x) < 1e-9 && Math.abs(f.y - e.y) < 1e-9) pts.pop()
    }
    if (pts.length === 1) {
      if (g.cap === 'round') polys.push(circle(pts[0]!, hw))
      else if (g.cap === 'square')
        polys.push([
          { x: pts[0]!.x - hw, y: pts[0]!.y - hw },
          { x: pts[0]!.x + hw, y: pts[0]!.y - hw },
          { x: pts[0]!.x + hw, y: pts[0]!.y + hw },
          { x: pts[0]!.x - hw, y: pts[0]!.y + hw }
        ])
      continue
    }
    const n = pts.length
    const segs = l.closed ? n : n - 1
    const dirs: Vec2[] = []
    for (let i = 0; i < segs; i++) {
      const a = pts[i]!
      const b = pts[(i + 1) % n]!
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      dirs.push({ x: (b.x - a.x) / len, y: (b.y - a.y) / len })
    }
    for (let i = 0; i < segs; i++) {
      const a = pts[i]!
      const b = pts[(i + 1) % n]!
      const d = dirs[i]!
      const nx = -d.y * hw
      const ny = d.x * hw
      let ax = a.x
      let ay = a.y
      let bx = b.x
      let by = b.y
      if (!l.closed && g.cap === 'square') {
        if (i === 0) {
          ax -= d.x * hw
          ay -= d.y * hw
        }
        if (i === segs - 1) {
          bx += d.x * hw
          by += d.y * hw
        }
      }
      polys.push(
        orient([
          { x: ax + nx, y: ay + ny },
          { x: bx + nx, y: by + ny },
          { x: bx - nx, y: by - ny },
          { x: ax - nx, y: ay - ny }
        ])
      )
    }
    // Uniones en vértices interiores (y en todos si es cerrado)
    for (let i = 0; i < n; i++) {
      if (!l.closed && (i === 0 || i === n - 1)) continue
      const d1 = dirs[(i - 1 + segs) % segs]!
      const d2 = dirs[i % segs]!
      const v = pts[i]!
      if (g.join === 'round') {
        polys.push(circle(v, hw))
        continue
      }
      const cross = d1.x * d2.y - d1.y * d2.x
      if (Math.abs(cross) < 1e-9) continue
      const sgn = cross > 0 ? -1 : 1
      const p1 = { x: v.x + sgn * -d1.y * hw, y: v.y + sgn * d1.x * hw }
      const p2 = { x: v.x + sgn * -d2.y * hw, y: v.y + sgn * d2.x * hw }
      const tri = [v, p1, p2]
      if (g.join === 'miter') {
        const dot = d1.x * d2.x + d1.y * d2.y
        // longitud del pico / ancho = 1 / sin(θ/2), con θ el ángulo entre segmentos
        const sinHalf = Math.sqrt(Math.max(0, (1 - dot) / 2))
        const cosHalf = Math.sqrt(Math.max(0, (1 + dot) / 2))
        if (sinHalf > 1e-6 && cosHalf > 1e-6 && 1 / cosHalf <= g.miterLimit) {
          // el pico está en la bisectriz exterior a distancia hw / cos(φ/2), φ = giro
          const mx = p1.x + p2.x - 2 * v.x
          const my = p1.y + p2.y - 2 * v.y
          const ml = Math.hypot(mx, my)
          const dist = hw / cosHalf
          tri.splice(2, 0, { x: v.x + (mx / ml) * dist, y: v.y + (my / ml) * dist })
        }
      }
      polys.push(orient(tri))
    }
    if (!l.closed && g.cap === 'round') {
      polys.push(circle(pts[0]!, hw), circle(pts[n - 1]!, hw))
    }
  }
  return polys
}

export function thickStroke(
  lines: Polyline[],
  width: number,
  g: StrokeGeom,
  w: number,
  h: number
): Coverage {
  return fillPolygons(strokePolygons(lines, width, g), 'nonzero', w, h)
}

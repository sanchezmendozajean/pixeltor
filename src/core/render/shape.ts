// Rasterización de formas: geometría → polilíneas → cobertura → ShapeBitmap (specs/03).

import { Bitmap } from '../raster/bitmap'
import { compositeAt, compositeOver } from '../raster/blend'
import {
  type Coverage,
  coverageSub,
  dilateDisc,
  emptyCoverage,
  erodeDisc,
  fillPolygons,
  fillPolygonsClosed
} from '../raster/scan'
import { type Polyline, thickStroke, thinStroke } from '../raster/stroke'
import { apply, flattenCubic, isTranslateOnly, multiply } from '../geometry/geometry'
import type {
  Anchor,
  GradientPaint,
  GroupShape,
  Mat2D,
  PathShape,
  Shape,
  Stroke,
  SubPath,
  Vec2
} from '../model/shapes'
import type { RGBA } from '../model/types'
import { gradientSampler } from './paint'

const TOL = 0.1

function arc(cx: number, cy: number, r: number, a0: number, a1: number, out: Vec2[]): void {
  const n = Math.max(4, Math.ceil(r * 1.5))
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r })
  }
}

function flattenSubPath(sp: SubPath): Polyline {
  const pts: Vec2[] = []
  const n = sp.anchors.length
  if (n === 0) return { pts, closed: sp.closed }
  pts.push(sp.anchors[0]!.p)
  const segs = sp.closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const a = sp.anchors[i]!
    const b = sp.anchors[(i + 1) % n]!
    if (!a.out && !b.in) pts.push(b.p)
    else flattenCubic(a.p, a.out ?? a.p, b.in ?? b.p, b.p, TOL, pts)
  }
  if (sp.closed && pts.length > 1) pts.pop() // el último coincide con el primero
  return { pts, closed: sp.closed }
}

/** Polilíneas de la forma en coordenadas locales. */
function localLines(s: Shape): Polyline[] {
  switch (s.kind) {
    case 'rect': {
      const [tl, tr, br, bl] = s.radius.map((r) => Math.min(r, s.w / 2, s.h / 2)) as [
        number,
        number,
        number,
        number
      ]
      const pts: Vec2[] = []
      const { w, h } = s
      if (tl > 0) arc(tl, tl, tl, Math.PI, 1.5 * Math.PI, pts)
      else pts.push({ x: 0, y: 0 })
      if (tr > 0) arc(w - tr, tr, tr, 1.5 * Math.PI, 2 * Math.PI, pts)
      else pts.push({ x: w, y: 0 })
      if (br > 0) arc(w - br, h - br, br, 0, 0.5 * Math.PI, pts)
      else pts.push({ x: w, y: h })
      if (bl > 0) arc(bl, h - bl, bl, 0.5 * Math.PI, Math.PI, pts)
      else pts.push({ x: 0, y: h })
      return [{ pts, closed: true }]
    }
    case 'ellipse': {
      // Misma geometría que su trazado Bézier (`toEditablePath`): sin rotar ni escalar, los
      // extremos caen en el centro de los píxeles del borde, medio píxel dentro de la caja.
      const k = isTranslateOnly(s.transform) ? 0.5 : 0
      const rx = Math.max(0, s.rx - k)
      const ry = Math.max(0, s.ry - k)
      // de 1 o 2 px de lado no hay curva que valga: la caja de píxeles
      if (k > 0 && (s.rx <= 1 || s.ry <= 1))
        return [
          {
            closed: true,
            pts: [
              { x: -rx, y: -ry },
              { x: rx, y: -ry },
              { x: rx, y: ry },
              { x: -rx, y: ry }
            ]
          }
        ]
      const K = 0.5522847498
      const an = (p: Vec2, i: Vec2, o: Vec2): Anchor => ({ p, in: i, out: o, type: 'smooth' })
      return [
        flattenSubPath({
          closed: true,
          anchors: [
            an({ x: rx, y: 0 }, { x: rx, y: -ry * K }, { x: rx, y: ry * K }),
            an({ x: 0, y: ry }, { x: rx * K, y: ry }, { x: -rx * K, y: ry }),
            an({ x: -rx, y: 0 }, { x: -rx, y: ry * K }, { x: -rx, y: -ry * K }),
            an({ x: 0, y: -ry }, { x: -rx * K, y: -ry }, { x: rx * K, y: -ry })
          ]
        })
      ]
    }
    case 'line':
      return [{ pts: [s.a, s.b], closed: false }]
    case 'polygon': {
      const pts: Vec2[] = []
      for (let i = 0; i < s.sides; i++) {
        const a = -Math.PI / 2 + (i / s.sides) * Math.PI * 2
        pts.push({ x: Math.cos(a) * s.radius, y: Math.sin(a) * s.radius })
      }
      return [{ pts, closed: true }]
    }
    case 'star': {
      const pts: Vec2[] = []
      for (let i = 0; i < s.points * 2; i++) {
        const a = -Math.PI / 2 + (i / (s.points * 2)) * Math.PI * 2
        const r = i % 2 === 0 ? s.r1 : s.r2
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r })
      }
      return [{ pts, closed: true }]
    }
    case 'path':
      return s.subpaths.map(flattenSubPath)
    case 'group':
      return []
  }
}

/** Hijos del grupo con la transformación del grupo ya compuesta (coordenadas de imagen). */
function flatChildren(g: GroupShape): Shape[] {
  return g.children.map((c) => ({ ...c, transform: multiply(g.transform, c.transform) }))
}

/** Polilíneas en coordenadas de imagen. */
export function shapeLines(s: Shape): Polyline[] {
  if (s.kind === 'group') return flatChildren(s).flatMap(shapeLines)
  return localLines(s).map((l) => ({
    closed: l.closed,
    pts: l.pts.map((p) => apply(s.transform, p))
  }))
}

export interface ShapeMasks {
  fill: Coverage
  /** Contorno de 1 px centrado ya calculado por el camino rápido, si existe. */
  thin?: Coverage
}

/** ¿Todas las anclas del trazado están (en imagen) en el centro de un píxel? */
export function isPixelCentered(s: PathShape): boolean {
  const near = (v: number): boolean => Math.abs(v - Math.floor(v) - 0.5) < 1e-6
  return (
    s.subpaths.length > 0 &&
    s.subpaths.every((sp) =>
      sp.anchors.every((a) => {
        const p = apply(s.transform, a.p)
        return near(p.x) && near(p.y)
      })
    )
  )
}

/** Área con signo (en pantalla) de un polígono. */
function signedArea(pts: Vec2[]): number {
  let a = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!
    a += p.x * q.y - q.x * p.y
  })
  return a
}

function contains(poly: Vec2[], p: Vec2): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside
  }
  return inside
}

/**
 * Contornos cerrados con el lado del relleno de cada uno: el del interior de su polígono, o el
 * exterior si está dentro de un número impar de los demás (un hueco).
 */
function fillSides(lines: Polyline[]): Polyline[] {
  return lines.map((l, i) => {
    const depth = lines.filter((o, j) => j !== i && o.pts.length > 2 && contains(o.pts, l.pts[0]!))
    const hole = depth.length % 2 === 1
    const own = signedArea(l.pts) < 0 ? -1 : 1
    return { pts: l.pts, closed: true, inward: (hole ? -own : own) as 1 | -1 }
  })
}

function fillMask(s: Shape, lines: Polyline[], w: number, h: number): ShapeMasks {
  if (s.kind === 'line') return { fill: emptyCoverage(w, h) }
  const rule = s.kind === 'path' ? s.fillRule : 'nonzero'
  // Un trazado con todas las anclas en centros de píxel pinta también los píxeles que su
  // contorno atraviesa por el centro; así el contorno y el dibujo coinciden.
  const fill = s.kind === 'path' && isPixelCentered(s) ? fillPolygonsClosed : fillPolygons
  const cov = fill(
    lines.map((l) => l.pts),
    rule,
    w,
    h
  )
  // Regla única de relleno (convención del pixel art): el relleno incluye el contorno de 1 px de su
  // propio borde, así que un relleno y un contorno del mismo trazado coinciden (y una elipse
  // convertida en trazado da los mismos píxeles que la elipse).
  const edge = thinStroke(fillSides(lines), true, w, h)
  for (let i = 0; i < cov.length; i++) if (edge[i]) cov[i] = 255
  return { fill: cov }
}

function strokeMask(st: Stroke, lines: Polyline[], m: ShapeMasks, w: number, h: number): Coverage {
  const g = { cap: st.cap, join: st.join, miterLimit: st.miterLimit }
  const closedShape = lines.every((l) => l.closed)
  const width = Math.max(1, Math.round(st.width))
  const off = Math.max(0, Math.round(st.offset))
  if (!closedShape || st.align === 'center') {
    if (width === 1) return m.thin ?? thinStroke(lines, st.pixelPerfect, w, h)
    return thickStroke(lines, width, g, w, h)
  }
  // Anillos de píxeles: erosión hacia dentro / dilatación hacia fuera del relleno.
  if (st.align === 'outside')
    return coverageSub(dilateDisc(m.fill, w, h, off + width), dilateDisc(m.fill, w, h, off))
  return coverageSub(erodeDisc(m.fill, w, h, off), erodeDisc(m.fill, w, h, off + width))
}

/** Capa de pintura: cada píxel cubierto toma su color (fijo o muestreado en coordenadas de imagen). */
function paintBitmap(
  cov: Coverage,
  color: (x: number, y: number) => RGBA,
  w: number,
  h: number
): Bitmap {
  const bmp = new Bitmap(w, h)
  const d = bmp.data
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!cov[i]) continue
      const c = color(x, y)
      d[i * 4] = c.r
      d[i * 4 + 1] = c.g
      d[i * 4 + 2] = c.b
      d[i * 4 + 3] = c.a
    }
  return bmp
}

/**
 * `origin` es la posición de la región en la imagen y `paintTransform` la transformación real de la
 * forma: los degradados se evalúan en coordenadas de imagen (el tramado queda anclado a la imagen).
 */
function renderShapeFull(
  s: Shape,
  w: number,
  h: number,
  origin: Vec2,
  paintTransform: Mat2D
): Bitmap {
  const out = new Bitmap(w, h)
  const lines = shapeLines(s)
  const masks = fillMask(s, lines, w, h)
  const ap = s.appearance
  for (const id of ap.stack) {
    const f = ap.fills.find((x) => x.id === id)
    const st = f ? null : ap.strokes.find((x) => x.id === id)
    const attr = f ?? st
    if (!attr || !attr.enabled) continue
    const cov = f ? masks.fill : strokeMask(st!, lines, masks, w, h)
    const paint = attr.paint
    if (paint.type !== 'solid') {
      const sample = gradientSampler(paint, paintTransform)
      const colorAt = (x: number, y: number) => sample(x + origin.x, y + origin.y)
      compositeOver(out, paintBitmap(cov, colorAt, w, h), attr.blendMode, attr.opacity)
      continue
    }
    const c = paint.color
    if (attr.blendMode === 'normal' && attr.opacity === 1 && c.a === 255) {
      // Relleno opaco: se escribe directo en el bitmap.
      const d = out.data
      for (let i = 0; i < cov.length; i++) {
        if (!cov[i]) continue
        d[i * 4] = c.r
        d[i * 4 + 1] = c.g
        d[i * 4 + 2] = c.b
        d[i * 4 + 3] = 255
      }
    } else
      compositeOver(
        out,
        paintBitmap(cov, () => c, w, h),
        attr.blendMode,
        attr.opacity
      )
  }
  return out
}

/** Resultado de rasterizar una forma: bitmap recortado a su caja, colocado en (x, y) de la imagen. */
export interface ShapeBitmap {
  x: number
  y: number
  bitmap: Bitmap
}

/**
 * Rasteriza solo la caja de la forma (más el margen que necesitan sus contornos), recortada a la
 * imagen. El borde de la región coincide con el de la imagen o queda vacío, así que el resultado
 * es idéntico al de rasterizar la imagen entera.
 */
export function renderShapeRegion(s: Shape, w: number, h: number): ShapeBitmap | null {
  if (s.kind === 'group') return renderGroup(s, w, h)
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const l of shapeLines(s))
    for (const p of l.pts) {
      x0 = Math.min(x0, p.x)
      y0 = Math.min(y0, p.y)
      x1 = Math.max(x1, p.x)
      y1 = Math.max(y1, p.y)
    }
  if (x0 === Infinity) return null
  let margin = 2
  for (const st of s.appearance.strokes) {
    if (!st.enabled) continue
    const reach = Math.max(st.width + st.offset, (st.width * Math.max(1, st.miterLimit)) / 2)
    margin = Math.max(margin, Math.ceil(reach) + 2)
  }
  // La región puede salirse del lienzo hasta `margin` px: así un contorno interior no se pierde
  // cuando la forma toca el borde del lienzo, y uno que cruza el borde no deja anillo en él.
  const rx = Math.max(-margin, Math.floor(x0) - margin)
  const ry = Math.max(-margin, Math.floor(y0) - margin)
  const rw = Math.min(w + margin, Math.ceil(x1) + margin + 1) - rx
  const rh = Math.min(h + margin, Math.ceil(y1) + margin + 1) - ry
  if (rw <= 0 || rh <= 0) return null
  const t = s.transform
  const shifted: Shape = { ...s, transform: [t[0], t[1], t[2], t[3], t[4] - rx, t[5] - ry] }
  return { x: rx, y: ry, bitmap: renderShapeFull(shifted, rw, rh, { x: rx, y: ry }, t) }
}

/** Un grupo se compone aparte (hijos de abajo arriba) y después se aplica como una sola forma. */
function renderGroup(g: GroupShape, w: number, h: number): ShapeBitmap | null {
  const parts: { sh: Shape; r: ShapeBitmap }[] = []
  for (const c of flatChildren(g)) {
    if (!c.visible) continue
    const r = renderShapeRegion(c, w, h)
    if (r) parts.push({ sh: c, r })
  }
  if (!parts.length) return null
  const x0 = Math.min(...parts.map((p) => p.r.x))
  const y0 = Math.min(...parts.map((p) => p.r.y))
  const x1 = Math.max(...parts.map((p) => p.r.x + p.r.bitmap.width))
  const y1 = Math.max(...parts.map((p) => p.r.y + p.r.bitmap.height))
  const out = new Bitmap(x1 - x0, y1 - y0)
  for (const { sh, r } of parts)
    compositeAt(out, r.bitmap, r.x - x0, r.y - y0, sh.blendMode, sh.opacity)
  return { x: x0, y: y0, bitmap: out }
}

/** Rasteriza la forma a una imagen completa (estampado y pruebas). */
export function renderShape(s: Shape, w: number, h: number): Bitmap {
  const out = new Bitmap(w, h)
  const r = renderShapeRegion(s, w, h)
  if (!r) return out
  const x0 = Math.max(0, r.x)
  const x1 = Math.min(w, r.x + r.bitmap.width)
  for (let y = Math.max(0, r.y); y < Math.min(h, r.y + r.bitmap.height); y++)
    out.data.set(
      r.bitmap.data.subarray(
        ((y - r.y) * r.bitmap.width + (x0 - r.x)) * 4,
        ((y - r.y) * r.bitmap.width + (x1 - r.x)) * 4
      ),
      (y * w + x0) * 4
    )
  return out
}

/** Alfa del ShapeBitmap en el píxel (x, y) de la imagen. */
export function shapeAlphaAt(r: ShapeBitmap | null, x: number, y: number): number {
  if (!r) return 0
  const px = x - r.x
  const py = y - r.y
  if (px < 0 || py < 0 || px >= r.bitmap.width || py >= r.bitmap.height) return 0
  return r.bitmap.data[(py * r.bitmap.width + px) * 4 + 3]!
}

const cache = new Map<string, ShapeBitmap | null>()
const CACHE_MAX = 64

/** Como `renderShapeRegion`, con caché por contenido (la forma es JSON puro). */
export function renderShapeCached(s: Shape, w: number, h: number): ShapeBitmap | null {
  const key = `${w}x${h}|${JSON.stringify(s)}`
  if (cache.has(key)) {
    const hit = cache.get(key)!
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const r = renderShapeRegion(s, w, h)
  cache.set(key, r)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
  return r
}

/** Rectángulo de píxeles realmente pintados (alfa > 0) de un ShapeBitmap, en coordenadas de imagen. */
export function pixelBounds(
  r: ShapeBitmap | null
): { x: number; y: number; w: number; h: number } | null {
  if (!r) return null
  const { width: w, height: h, data } = r.bitmap
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  return x1 < 0 ? null : { x: r.x + x0, y: r.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** Degradado inicial para una forma: de izquierda a derecha de su caja local (radial: del centro al borde). */
export function defaultGradient(
  s: Shape,
  type: GradientPaint['type'],
  from: RGBA,
  to: RGBA
): GradientPaint {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const l of localLines(s))
    for (const p of l.pts) {
      x0 = Math.min(x0, p.x)
      y0 = Math.min(y0, p.y)
      x1 = Math.max(x1, p.x)
      y1 = Math.max(y1, p.y)
    }
  if (x0 === Infinity) {
    x0 = y0 = 0
    x1 = y1 = 1
  }
  const cy = (y0 + y1) / 2
  const cx = (x0 + x1) / 2
  const [a, b] =
    type === 'linear'
      ? [
          { x: x0, y: cy },
          { x: x1, y: cy }
        ]
      : [
          { x: cx, y: cy },
          { x: x1, y: cy }
        ]
  return {
    type,
    stops: [
      { offset: 0, color: from },
      { offset: 1, color: to }
    ],
    from: a,
    to: b,
    pixelMode: { mode: 'smooth' }
  }
}

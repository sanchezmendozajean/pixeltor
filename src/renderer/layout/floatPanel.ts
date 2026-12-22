// Geometría de los paneles flotantes de la columna de iconos: mover, redimensionar y mantenerlos
// dentro de la ventana. Funciones puras (sin DOM) para poder probarlas.

export interface Geom {
  x: number
  y: number
  w: number
  h: number
}
export interface Edges {
  l?: boolean
  r?: boolean
  t?: boolean
  b?: boolean
}
export interface Viewport {
  w: number
  h: number
}

export const FLOAT_MIN = { w: 220, h: 140 } as const
export const FLOAT_KEY = 'pixeltor.floatPanels'

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

/** Ajusta tamaño y posición para que el panel quepa entero en la ventana. */
export function fitGeom(g: Geom, vp: Viewport): Geom {
  const w = clamp(g.w, FLOAT_MIN.w, Math.max(FLOAT_MIN.w, vp.w))
  const h = clamp(g.h, FLOAT_MIN.h, Math.max(FLOAT_MIN.h, vp.h))
  return {
    w: Math.round(w),
    h: Math.round(h),
    x: Math.round(clamp(g.x, 0, Math.max(0, vp.w - w))),
    y: Math.round(clamp(g.y, 0, Math.max(0, vp.h - h)))
  }
}

export function moveGeom(start: Geom, dx: number, dy: number, vp: Viewport): Geom {
  return fitGeom({ ...start, x: start.x + dx, y: start.y + dy }, vp)
}

/** Redimensiona desde los bordes indicados: el borde opuesto no se mueve y no se sale de la ventana. */
export function resizeGeom(start: Geom, edges: Edges, dx: number, dy: number, vp: Viewport): Geom {
  let { x, y, w, h } = start
  if (edges.r) w = clamp(start.w + dx, FLOAT_MIN.w, vp.w - start.x)
  if (edges.l) {
    w = clamp(start.w - dx, FLOAT_MIN.w, start.x + start.w)
    x = start.x + start.w - w
  }
  if (edges.b) h = clamp(start.h + dy, FLOAT_MIN.h, vp.h - start.y)
  if (edges.t) {
    h = clamp(start.h - dy, FLOAT_MIN.h, start.y + start.h)
    y = start.y + start.h - h
  }
  return fitGeom({ x, y, w, h }, vp)
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** Lee lo guardado; descarta lo que no sea una geometría válida. */
export function parseGeoms(raw: string | null): Record<string, Geom> {
  if (!raw) return {}
  try {
    const data = JSON.parse(raw) as Record<string, Partial<Geom> | null>
    const out: Record<string, Geom> = {}
    for (const [id, g] of Object.entries(data ?? {}))
      if (g && finite(g.x) && finite(g.y) && finite(g.w) && finite(g.h) && g.w > 0 && g.h > 0)
        out[id] = { x: g.x, y: g.y, w: g.w, h: g.h }
    return out
  } catch {
    return {}
  }
}

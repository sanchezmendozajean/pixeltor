// Posición de los tiradores de la caja de selección. Los de las esquinas y los bordes se colocan en
// el centro del píxel del borde (no en la arista entre dos píxeles), para que queden encima de un
// píxel de la forma; los tiradores intermedios van en el centro exacto de la caja (con un número
// par de píxeles caen sobre la arista central).

export interface HandleBox {
  x: number
  y: number
  w: number
  h: number
  /** Extensión exacta de las anclas cuando sobresalen del marco (ver `Box.ext`). */
  ext?: { x0: number; y0: number; x1: number; y1: number }
}

/**
 * Posición en esa fracción: 0 = centro del primer píxel, 1 = del último, 0,5 = centro de la caja.
 * `lo` y `hi` ensanchan los bordes para cubrir anclas que quedan más allá de esos centros.
 */
function along(start: number, size: number, f: number, lo?: number, hi?: number): number {
  if (size < 1 && lo === undefined && hi === undefined) return start + size * f // caja degenerada
  const a = lo ?? (size < 1 ? start : start + 0.5)
  const b = hi ?? (size < 1 ? start + size : start + size - 0.5)
  if (f <= 0) return a
  if (f >= 1) return b
  return (a + b) / 2
}

/** Posición en imagen del tirador (hx, hy ∈ {0, 0.5, 1}). */
export function handlePoint(b: HandleBox, hx: number, hy: number): { x: number; y: number } {
  return {
    x: along(b.x, b.w, hx, b.ext?.x0, b.ext?.x1),
    y: along(b.y, b.h, hy, b.ext?.y0, b.ext?.y1)
  }
}

/**
 * Arista de la caja que se lleva al píxel `p` al arrastrar un tirador: el tirador de la izquierda
 * o de arriba queda sobre ese píxel (arista = su inicio) y el de la derecha o de abajo también
 * (arista = su final). La caja abarca píxeles completos; las anclas se encajan a 1 px al soltar.
 */
export function edgeForPixel(f: number, h: number): number {
  return h === 0 ? Math.floor(f) : h === 1 ? Math.floor(f) + 1 : Math.round(f)
}

import { describe, expect, it } from 'vitest'
import { dilateDisc, erodeDisc } from '@core/raster/scan'

// Referencia de fuerza bruta: distancia euclídea al cuadrado al píxel más cercano del otro tipo.
function nearestSq(
  c: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  want: boolean
): number {
  let best = Infinity
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++)
      if (!!c[yy * w + xx] === want) best = Math.min(best, (xx - x) ** 2 + (yy - y) ** 2)
  return best
}

function expected(c: Uint8Array, w: number, h: number, r: number, dilate: boolean): Uint8Array {
  const o = new Uint8Array(c.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (dilate) o[i] = nearestSq(c, w, h, x, y, true) <= r * r ? 255 : 0
      else o[i] = c[i] && nearestSq(c, w, h, x, y, false) > r * r ? 255 : 0
    }
  return o
}

// PRNG determinista (mulberry32)
function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('dilateDisc / erodeDisc', () => {
  it('coinciden con la distancia euclídea exacta (formas dispersas, manchas y bordes del lienzo)', () => {
    const rand = rng(42)
    const W = 23
    const H = 17
    for (const density of [0.03, 0.2, 0.5, 0.9])
      for (let rep = 0; rep < 3; rep++) {
        const c = new Uint8Array(W * H)
        for (let i = 0; i < c.length; i++) c[i] = rand() < density ? 255 : 0
        // un bloque pegado al borde del lienzo
        for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) c[y * W + x] = 255
        for (const r of [1, 2, 3, 5, 9, 30]) {
          expect(dilateDisc(c, W, H, r), `dilatar d=${density} r=${r}`).toEqual(
            expected(c, W, H, r, true)
          )
          expect(erodeDisc(c, W, H, r), `erosionar d=${density} r=${r}`).toEqual(
            expected(c, W, H, r, false)
          )
        }
      }
  })

  it('el lienzo vacío o lleno no cambia', () => {
    const empty = new Uint8Array(12 * 9)
    const full = new Uint8Array(12 * 9).fill(255)
    expect(dilateDisc(empty, 12, 9, 2)).toEqual(empty)
    expect(erodeDisc(full, 12, 9, 2)).toEqual(full)
  })
})

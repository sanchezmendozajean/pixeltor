import { describe, expect, it } from 'vitest'
import {
  FLOAT_MIN,
  fitGeom,
  moveGeom,
  parseGeoms,
  resizeGeom
} from '../../src/renderer/layout/floatPanel'

const vp = { w: 1000, h: 700 }
const g = { x: 400, y: 200, w: 300, h: 250 }

describe('panel flotante', () => {
  it('mueve y no deja que el panel salga de la ventana', () => {
    expect(moveGeom(g, 50, -20, vp)).toEqual({ x: 450, y: 180, w: 300, h: 250 })
    expect(moveGeom(g, -9999, -9999, vp)).toMatchObject({ x: 0, y: 0 })
    expect(moveGeom(g, 9999, 9999, vp)).toMatchObject({ x: 700, y: 450 })
  })

  it('redimensiona desde el borde derecho e inferior sin mover el origen', () => {
    expect(resizeGeom(g, { r: true, b: true }, 40, 30, vp)).toEqual({
      x: 400,
      y: 200,
      w: 340,
      h: 280
    })
  })

  it('redimensiona desde el borde izquierdo y superior dejando fijo el opuesto', () => {
    const r = resizeGeom(g, { l: true, t: true }, -60, -40, vp)
    expect(r).toEqual({ x: 340, y: 160, w: 360, h: 290 })
    expect(r.x + r.w).toBe(g.x + g.w)
    expect(r.y + r.h).toBe(g.y + g.h)
  })

  it('respeta el tamaño mínimo y el borde opuesto no se mueve', () => {
    const r = resizeGeom(g, { l: true, t: true }, 9999, 9999, vp)
    expect(r.w).toBe(FLOAT_MIN.w)
    expect(r.h).toBe(FLOAT_MIN.h)
    expect(r.x + r.w).toBe(g.x + g.w)
    expect(r.y + r.h).toBe(g.y + g.h)
  })

  it('no crece más allá de la ventana', () => {
    expect(resizeGeom(g, { r: true, b: true }, 9999, 9999, vp)).toMatchObject({ w: 600, h: 500 })
    expect(resizeGeom(g, { l: true, t: true }, -9999, -9999, vp)).toMatchObject({
      x: 0,
      y: 0,
      w: 700,
      h: 450
    })
  })

  it('ajusta un panel guardado cuando la ventana se hizo más pequeña', () => {
    expect(fitGeom({ x: 900, y: 600, w: 300, h: 250 }, { w: 800, h: 500 })).toEqual({
      x: 500,
      y: 250,
      w: 300,
      h: 250
    })
    expect(fitGeom({ x: 0, y: 0, w: 5000, h: 5000 }, { w: 800, h: 500 })).toMatchObject({
      w: 800,
      h: 500
    })
  })

  it('lee lo guardado y descarta lo inválido', () => {
    const raw = JSON.stringify({
      stroke: { x: 1, y: 2, w: 300, h: 200 },
      malo: { x: 'a', y: 2, w: 300, h: 200 },
      cero: { x: 0, y: 0, w: 0, h: 10 },
      nulo: null
    })
    expect(parseGeoms(raw)).toEqual({ stroke: { x: 1, y: 2, w: 300, h: 200 } })
    expect(parseGeoms('no es json')).toEqual({})
    expect(parseGeoms(null)).toEqual({})
  })
})

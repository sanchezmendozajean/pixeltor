import { describe, expect, it } from 'vitest'
import {
  DocumentSession,
  addShape,
  color,
  makeAppearance,
  makePath,
  makeRect,
  shapesBox,
  type Anchor
} from '@core/index'
import { handlePoint } from '../../src/renderer/tools/boxHandles'

const RED = color(255, 0, 0)
const corner = (x: number, y: number): Anchor => ({
  p: { x, y },
  in: null,
  out: null,
  type: 'corner'
})

function boxOf(points: [number, number][]) {
  const s = DocumentSession.create(64, 64)
  addShape(
    s,
    makePath(
      [{ anchors: points.map(([x, y]) => corner(x, y)), closed: true }],
      makeAppearance(RED, null)
    )
  )
  return shapesBox(s, [s.selectedShapes[0]!])!
}

describe('caja de selección y anclas sobre la arista del píxel', () => {
  it('anclas en el centro de los píxeles: el marco ya las cubre y no hay extensión', () => {
    const b = boxOf([
      [10.5, 10.5],
      [29.5, 12.5],
      [20.5, 29.5]
    ])
    expect(b.ext).toBeUndefined()
  })

  it('anclas sobre la arista del píxel: la extensión las cubre por los cuatro lados', () => {
    const b = boxOf([
      [10, 10],
      [30, 12],
      [20, 30]
    ])
    // la caja sigue ocupando píxeles completos; sólo cambia dónde se dibuja el marco
    expect(b).toMatchObject({ x: 10, y: 10, w: 20, h: 20 })
    expect(b.ext).toEqual({ x0: 10, y0: 10, x1: 30, y1: 30 })
  })

  it('una sola ancla más allá del centro del último píxel basta para ensanchar ese lado', () => {
    const b = boxOf([
      [8.5, 11.5],
      [23.5, 11.5],
      [24, 36.5],
      [8.5, 36.5]
    ])
    expect(b).toMatchObject({ x: 8, w: 16 })
    // izquierda, arriba y abajo ya pasan por centros de píxel; sólo la derecha se ensancha a 24
    expect(b.ext).toEqual({ x0: 8.5, y0: 11.5, x1: 24, y1: 36.5 })
  })

  it('una forma que no es un trazado no lleva extensión', () => {
    const s = DocumentSession.create(64, 64)
    addShape(s, makeRect(4, 6, 20, 16, makeAppearance(RED, null)))
    expect(shapesBox(s, [s.selectedShapes[0]!])).toEqual({ x: 4, y: 6, w: 20, h: 16 })
  })

  it('el marco y los tiradores caen sobre la extensión y los intermedios quedan centrados', () => {
    const b = boxOf([
      [8.5, 11.5],
      [23.5, 11.5],
      [24, 36.5],
      [8.5, 36.5]
    ])
    expect(handlePoint(b, 0, 0)).toEqual({ x: 8.5, y: 11.5 })
    expect(handlePoint(b, 1, 1)).toEqual({ x: 24, y: 36.5 })
    expect(handlePoint(b, 0.5, 0.5)).toEqual({ x: 16.25, y: 24 })
  })

  it('sin extensión los tiradores siguen en el centro de los píxeles del borde', () => {
    const plain = { x: 4, y: 6, w: 20, h: 16 }
    expect(handlePoint(plain, 0, 0)).toEqual({ x: 4.5, y: 6.5 })
    expect(handlePoint(plain, 1, 1)).toEqual({ x: 23.5, y: 21.5 })
    expect(handlePoint(plain, 0.5, 0.5)).toEqual({ x: 14, y: 14 })
    // caja degenerada (menos de un píxel): sin píxel al que ceñirse
    expect(handlePoint({ x: 3, y: 3, w: 0.4, h: 0.4 }, 1, 1)).toEqual({ x: 3.4, y: 3.4 })
  })
})

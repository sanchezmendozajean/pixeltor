import { describe, expect, it } from 'vitest'
import {
  DocumentSession,
  MoveTransform,
  addShape,
  color,
  getShape,
  makeAppearance,
  makeRect,
  moveMatrix,
  shapesBox
} from '@core/index'

const RED = color(255, 0, 0)

function setup() {
  const s = DocumentSession.create(64, 64)
  const a = makeRect(10, 10, 8, 8, makeAppearance(RED, null))
  const b = makeRect(30, 30, 6, 6, makeAppearance(RED, null))
  addShape(s, a)
  addShape(s, b)
  const entries = () => s.history.entries.length
  return { s, a, b, entries }
}

describe('Mover… (MoveTransform)', () => {
  it('la vista previa se rehace desde el original y cancelar no deja rastro', () => {
    const { s, a, entries } = setup()
    const n = entries()
    const mt = new MoveTransform(s, [a.id])
    mt.apply({ dx: 5, dy: 3, rotation: 0, copies: 0 })
    expect(getShape(s, a.id)!.transform.slice(4)).toEqual([15, 13])
    // un segundo apply no acumula: parte otra vez del original
    mt.apply({ dx: 2, dy: 0, rotation: 0, copies: 0 })
    expect(getShape(s, a.id)!.transform.slice(4)).toEqual([12, 10])
    mt.cancel()
    expect(getShape(s, a.id)!.transform.slice(4)).toEqual([10, 10])
    expect(entries()).toBe(n)
  })

  it('aceptar deja un único paso de historial deshacible', () => {
    const { s, a, entries } = setup()
    const n = entries()
    const mt = new MoveTransform(s, [a.id])
    for (const dx of [1, 4, 9]) mt.apply({ dx, dy: 0, rotation: 0, copies: 0 })
    expect(mt.end()).toBe(true)
    expect(entries()).toBe(n + 1)
    expect(getShape(s, a.id)!.transform.slice(4)).toEqual([19, 10])
    s.undo()
    expect(getShape(s, a.id)!.transform.slice(4)).toEqual([10, 10])
  })

  it('duplicar: los originales se quedan y cada copia suma el mismo movimiento', () => {
    const { s, a } = setup()
    const mt = new MoveTransform(s, [a.id])
    mt.apply({ dx: 10, dy: 0, rotation: 0, copies: 3 })
    mt.end('Duplicar')
    const xs = s.image.layers.flatMap((l) => l.shapes.map((sh) => sh.transform[4]))
    expect(xs.sort((p, q) => p - q)).toEqual([10, 20, 30, 30, 40]) // a, 3 copias de a y b (30)
    // la selección queda en la última copia
    expect(s.selectedShapes).toHaveLength(1)
    expect(getShape(s, s.selectedShapes[0]!)!.transform[4]).toBe(40)
    expect(getShape(s, s.selectedShapes[0]!)!.name).toContain('copia')
  })

  it('copiar sin movimiento crea la copia en el mismo sitio', () => {
    const { s, a, entries } = setup()
    const n = entries()
    const count = () => s.image.layers.reduce((t, l) => t + l.shapes.length, 0)
    const before = count()
    const mt = new MoveTransform(s, [a.id])
    mt.apply({ dx: 0, dy: 0, rotation: 0, copies: 0 })
    expect(count()).toBe(before) // sin copias ni movimiento no pasa nada
    mt.apply({ dx: 0, dy: 0, rotation: 0, copies: 1 })
    expect(count()).toBe(before + 1)
    mt.end('Duplicar y mover')
    expect(entries()).toBe(n + 1)
    expect(getShape(s, s.selectedShapes[0]!)!.transform[4]).toBe(getShape(s, a.id)!.transform[4])
  })

  it('rotar 90° antihorario alrededor del centro de la selección', () => {
    const { s, a } = setup()
    const box = shapesBox(s, [a.id])!
    const mt = new MoveTransform(s, [a.id])
    mt.apply({ dx: 0, dy: 0, rotation: 90, copies: 0 })
    mt.end()
    // un cuadrado 8×8 girado 90° sigue ocupando la misma caja
    expect(shapesBox(s, [a.id])).toEqual(box)
    const m = moveMatrix({ x: 0, y: 0 }, { dx: 0, dy: 0, rotation: 90, copies: 0 })
    // antihorario en pantalla (Y hacia abajo): (1, 0) pasa a (0, -1)
    expect(Math.round(m[0] * 1 + m[2] * 0)).toBe(0)
    expect(Math.round(m[1] * 1 + m[3] * 0)).toBe(-1)
  })

  it('no mueve formas de una capa bloqueada', () => {
    const { s, a } = setup()
    s.activeLayer.locked = true
    const mt = new MoveTransform(s, [a.id])
    expect(mt.usable).toBe(false)
    mt.cancel()
  })
})

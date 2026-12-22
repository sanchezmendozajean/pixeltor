import { describe, expect, it } from 'vitest'
import {
  DocumentSession,
  STROKE_LIMITS,
  addShape,
  color,
  getShape,
  groupShapes,
  makeAppearance,
  makeRect,
  normalizeStrokePatch,
  setStrokeProps,
  strokeTargets,
  type Shape
} from '@core/index'
import type { Stroke } from '@core/model/shapes'

const RED = color(255, 0, 0)
const WHITE = color(255, 255, 255)

function fixture() {
  const s = DocumentSession.create(32, 32)
  const a = makeRect(2, 2, 10, 10, makeAppearance(RED, WHITE, 2))
  const b = makeRect(16, 16, 10, 10, makeAppearance(RED, WHITE, 5))
  const noStroke = makeRect(2, 20, 8, 8, makeAppearance(RED, null))
  addShape(s, a)
  addShape(s, b)
  addShape(s, noStroke)
  return { s, a, b, noStroke }
}

const stroke = (s: DocumentSession, sh: Shape): Stroke => getShape(s, sh.id)!.appearance.strokes[0]!

describe('contorno', () => {
  it('cambia el grosor de una forma y es deshacible', () => {
    const { s, a } = fixture()
    expect(setStrokeProps(s, [a.id], { width: 7 })).toBe(true)
    expect(stroke(s, a).width).toBe(7)
    s.undo()
    expect(stroke(s, a).width).toBe(2)
    s.redo()
    expect(stroke(s, a).width).toBe(7)
  })

  it('edita varias formas a la vez y omite las que no tienen contorno', () => {
    const { s, a, b, noStroke } = fixture()
    expect(setStrokeProps(s, [a.id, b.id, noStroke.id], { align: 'outside', cap: 'round' })).toBe(
      true
    )
    for (const sh of [a, b]) {
      expect(stroke(s, sh).align).toBe('outside')
      expect(stroke(s, sh).cap).toBe('round')
    }
    expect(getShape(s, noStroke.id)!.appearance.strokes).toHaveLength(0)
  })

  it('devuelve false y no crea historial si nada cambia', () => {
    const { s, a, noStroke } = fixture()
    expect(setStrokeProps(s, [a.id], { width: 2 })).toBe(false)
    expect(setStrokeProps(s, [noStroke.id], { width: 9 })).toBe(false)
    // Lo último en el historial sigue siendo la creación de formas, no un cambio de contorno.
    expect(s.undo()).not.toBe('Contorno')
  })

  it('acota el grosor, el desplazamiento y el límite de inglete', () => {
    const p = normalizeStrokePatch({ width: 999, offset: -3, miterLimit: 0 })
    expect(p).toEqual({
      width: STROKE_LIMITS.width.max,
      offset: STROKE_LIMITS.offset.min,
      miterLimit: STROKE_LIMITS.miterLimit.min
    })
    expect(normalizeStrokePatch({ width: 2.6 }).width).toBe(3)
    expect(normalizeStrokePatch({ width: Number.NaN })).toEqual({})
  })

  it('elige el contorno indicado y, si no, el de más arriba de la pila', () => {
    const s = DocumentSession.create(32, 32)
    const sh = makeRect(2, 2, 10, 10, makeAppearance(RED, WHITE, 2))
    addShape(s, sh)
    const live = getShape(s, sh.id)!
    const first = live.appearance.strokes[0]!
    expect(strokeTargets(s, [sh.id])).toEqual([first])
    expect(strokeTargets(s, [sh.id], 'no-existe')).toEqual([first])
    expect(strokeTargets(s, [sh.id], first.id)).toEqual([first])
  })

  it('recorre los grupos y respeta las capas bloqueadas', () => {
    const { s, a, b } = fixture()
    const g = groupShapes(s, [a.id, b.id])!
    expect(setStrokeProps(s, [g], { width: 4 })).toBe(true)
    expect(stroke(s, a).width).toBe(4)
    expect(stroke(s, b).width).toBe(4)
    s.activeLayer.locked = true
    expect(setStrokeProps(s, [g], { width: 9 })).toBe(false)
    expect(stroke(s, a).width).toBe(4)
  })

  it('funde los ajustes seguidos del mismo campo en una sola entrada', () => {
    const { s, a } = fixture()
    setStrokeProps(s, [a.id], { width: 3 })
    setStrokeProps(s, [a.id], { width: 4 })
    setStrokeProps(s, [a.id], { width: 5 })
    s.undo()
    expect(stroke(s, a).width).toBe(2)
  })
})

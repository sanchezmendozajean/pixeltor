import { describe, expect, it } from 'vitest'
import {
  DocumentSession,
  GuideDrag,
  addGuide,
  addShape,
  color,
  computeSnap,
  makeAppearance,
  makePath,
  makeRect,
  removeGuide
} from '@core/index'

const RED = color(255, 0, 0)
const ALL = { canvas: true, objects: true, guides: true }

function setup() {
  const s = DocumentSession.create(64, 64)
  const a = makeRect(10, 10, 8, 8, makeAppearance(RED, null))
  const b = makeRect(40, 30, 6, 6, makeAppearance(RED, null))
  addShape(s, a)
  addShape(s, b)
  return { s, a, b }
}

describe('ajuste (snapping)', () => {
  it('engancha el borde izquierdo al borde de otra forma dentro del radio', () => {
    const { s, a, b } = setup()
    // b arrastrada a x=20 (a ocupa 10..18): su borde izquierdo (20) va al borde derecho de a (18)
    const r = computeSnap(s, { x: 20, y: 30, w: 6, h: 6 }, [b.id], ALL, 3)
    expect(r.dx).toBe(-2)
    expect(r.lines.some((l) => l.axis === 'v' && l.pos === 18 && l.kind === 'object')).toBe(true)
    expect(a.id).toBeTruthy()
  })

  it('no engancha fuera del radio y no cuenta la forma que se mueve', () => {
    const { s, b } = setup()
    const r = computeSnap(
      s,
      { x: 25, y: 50, w: 6, h: 6 },
      [b.id],
      { canvas: false, objects: true, guides: false },
      3
    )
    expect(r.dx).toBe(0)
    expect(r.dy).toBe(0)
    expect(r.lines).toHaveLength(0)
  })

  it('engancha al borde y al centro del lienzo', () => {
    const { s, a } = setup()
    const r = computeSnap(
      s,
      { x: 2, y: 10, w: 8, h: 8 },
      [a.id],
      { canvas: true, objects: false, guides: false },
      3
    )
    expect(r.dx).toBe(-2)
    expect(r.lines[0]!.kind).toBe('canvas')
    const c = computeSnap(
      s,
      { x: 30, y: 10, w: 4, h: 4 },
      [a.id],
      { canvas: true, objects: false, guides: false },
      3
    )
    expect(c.dx).toBe(0) // centro del objeto en 32 = centro del lienzo
    expect(c.lines.some((l) => l.axis === 'v' && l.pos === 32)).toBe(true)
  })

  it('las opciones desactivadas no enganchan', () => {
    const { s, b } = setup()
    const r = computeSnap(
      s,
      { x: 12, y: 30, w: 6, h: 6 },
      [b.id],
      { canvas: false, objects: false, guides: false },
      5
    )
    expect(r.dx).toBe(0)
  })

  it('las guías enganchan y tienen prioridad sobre los objetos a igual distancia', () => {
    const { s, b } = setup()
    addGuide(s, 'v', 19)
    const r = computeSnap(s, { x: 20, y: 30, w: 6, h: 6 }, [b.id], ALL, 3)
    expect(r.dx).toBe(-1) // guía en 19 (más cerca que el borde del objeto en 18)
    expect(r.lines.some((l) => l.kind === 'guide')).toBe(true)
  })
})

describe('ajuste de puntos', () => {
  it('un punto (tamaño 0) engancha a bordes de objetos, al lienzo y a guías', () => {
    const { s } = setup()
    // a ocupa 10..18; el punto x=17 engancha a su borde derecho (18)
    const r = computeSnap(s, { x: 17, y: 40, w: 0, h: 0 }, [], ALL, 2)
    expect(r.dx).toBe(1)
    // y=63 engancha al borde inferior del lienzo (64)
    expect(r.dy).toBe(0)
    expect(computeSnap(s, { x: 30, y: 63, w: 0, h: 0 }, [], ALL, 2).dy).toBe(1)
    // las guías van por el centro del píxel (25 → 25,5): un punto en el centro del píxel siguiente la toma
    addGuide(s, 'v', 25)
    expect(s.image.guides![0]!.pos).toBe(25.5)
    expect(computeSnap(s, { x: 26.5, y: 40, w: 0, h: 0 }, [], ALL, 2).dx).toBe(-1)
  })
})

describe('guías', () => {
  it('crear, mover en vivo (un paso al soltar) y eliminar; deshacer', () => {
    const { s } = setup()
    const n = s.history.entries.length
    const id = addGuide(s, 'h', 20)
    expect(s.image.guides).toHaveLength(1)
    const d = new GuideDrag(s, id)
    for (const p of [21, 25, 30]) d.moveTo(p)
    expect(s.history.entries.length).toBe(n + 1)
    d.end()
    expect(s.history.entries.length).toBe(n + 2)
    expect(s.image.guides![0]!.pos).toBe(30.5)
    s.undo()
    expect(s.image.guides![0]!.pos).toBe(20.5)
    s.undo()
    expect(s.image.guides).toHaveLength(0)
    s.redo()
    expect(removeGuide(s, id)).toBe(true)
    expect(s.image.guides).toHaveLength(0)
  })

  it('una caja se acopla a una guía por el centro de su píxel de borde', () => {
    const { s, b } = setup()
    addGuide(s, 'v', 25) // 25,5
    // borde izquierdo en x = 26 → el centro de su primer píxel (26,5) queda a 1 px de la guía (25,5)
    const left = computeSnap(s, { x: 26, y: 50, w: 4, h: 6 }, [b.id], ALL, 2)
    expect(26 + left.dx).toBe(25)
    expect(left.lines.some((l) => l.kind === 'guide' && l.pos === 25.5)).toBe(true)
    // borde derecho en x + w = 27 → el centro de su último píxel (26,5) también queda a 1 px
    const right = computeSnap(s, { x: 23, y: 50, w: 4, h: 6 }, [b.id], ALL, 2)
    expect(23 + right.dx).toBe(22)
  })

  describe('anclas', () => {
    const corner = (x: number, y: number) => ({
      p: { x, y },
      in: null,
      out: null,
      type: 'corner' as const
    })
    const line = (pts: [number, number][]) =>
      makePath(
        [{ anchors: pts.map(([x, y]) => corner(x, y)), closed: false }],
        makeAppearance(null, RED)
      )

    it('un ancla se encaja a la posición exacta de otra ancla, también a medio píxel', () => {
      const s = DocumentSession.create(64, 64)
      const other = line([
        [10.5, 20.5],
        [30.5, 25.5]
      ])
      const mine = line([
        [10.5, 40.5],
        [30.5, 40.5]
      ])
      addShape(s, other)
      addShape(s, mine)
      // el ancla arrastrada está en (30, 25): a 0,5 px de x=30,5 y de y=25,5; el borde de la caja queda más lejos
      const r = computeSnap(s, { x: 30, y: 25, w: 0, h: 0 }, [mine.id], ALL, 3, {
        step: 0.5,
        anchors: true
      })
      expect(30 + r.dx).toBe(30.5)
      expect(25 + r.dy).toBe(25.5)
    })

    it('se encaja a las demás anclas de su propio trazado', () => {
      const s = DocumentSession.create(64, 64)
      const mine = line([
        [10.5, 10.5],
        [30.5, 40.5]
      ])
      addShape(s, mine)
      const r = computeSnap(s, { x: 12, y: 40, w: 0, h: 0 }, [mine.id], ALL, 3, {
        step: 0.5,
        points: [{ x: 10.5, y: 10.5 }]
      })
      expect(12 + r.dx).toBe(10.5)
    })

    it('un ancla en una arista salta a la guía (centro de píxel) si se permite cambiar de fase', () => {
      const s = DocumentSession.create(64, 64)
      addGuide(s, 'v', 20) // pasa por x = 20,5
      // ancla en la arista x = 20: sin phaseFree la guía es inalcanzable
      const fixed = computeSnap(s, { x: 20, y: 5, w: 0, h: 0 }, [], ALL, 1)
      expect(fixed.dx).toBe(0)
      const free = computeSnap(s, { x: 20, y: 5, w: 0, h: 0 }, [], ALL, 1, { phaseFree: true })
      expect(20 + free.dx).toBe(20.5)
      expect(free.lines.some((l) => l.kind === 'guide' && l.pos === 20.5)).toBe(true)
    })

    it('sin la opción, las anclas de otras formas no cuentan', () => {
      const s = DocumentSession.create(64, 64)
      const other = line([
        [9.5, 20.5],
        [30.5, 20.5]
      ])
      addShape(s, other)
      const r = computeSnap(s, { x: 9.5, y: 22.5, w: 0, h: 0 }, [], { ...ALL, canvas: false }, 0.5)
      expect(r.dy).toBe(0)
    })
  })
})

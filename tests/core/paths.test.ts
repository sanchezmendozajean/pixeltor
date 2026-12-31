import { describe, expect, it } from 'vitest'
import { thinStroke } from '../../src/core/raster/stroke'
import { shapeLines } from '../../src/core/render/shape'
import { snapAnchorAxis, toPath } from '../../src/core/tools/paths'
import {
  AnchorDrag,
  Bitmap,
  DocumentSession,
  ShapeScale,
  addAnchorAt,
  addMidAnchors,
  centerAnchors,
  addShape,
  color,
  composeImage,
  convertAnchor,
  convertToPath,
  deleteAnchor,
  getShape,
  makeAppearance,
  makeEllipse,
  makePath,
  makePolygon,
  makeRect,
  makeStar,
  renderShape,
  shapesBox,
  pixelBounds,
  renderShapeRegion,
  type PathShape
} from '@core/index'

const RED = color(255, 0, 0)
const render = (s: DocumentSession) => {
  const out = new Bitmap(s.image.width, s.image.height)
  composeImage(s.image, s.rasters, out)
  return out
}

describe('convertir en trazado', () => {
  it('rectángulo, polígono y estrella conservan los píxeles', () => {
    for (const make of [
      () => makeRect(3, 4, 12, 9, makeAppearance(RED, null)),
      () => makePolygon(16, 16, 10, 6, makeAppearance(RED, null)),
      () => makeStar(16, 16, 12, 5, 5, makeAppearance(RED, null))
    ]) {
      const s = DocumentSession.create(32, 32)
      const sh = make()
      addShape(s, sh)
      const before = render(s).data.slice()
      expect(convertToPath(s, [sh.id])).toBe(true)
      expect(getShape(s, sh.id)!.kind).toBe('path')
      expect(render(s).data).toEqual(before)
      s.undo()
      expect(getShape(s, sh.id)!.kind).not.toBe('path')
    }
  })

  it('el rectángulo redondeado y la elipse se convierten a Bézier (aproximado)', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(2, 2, 20, 20, makeAppearance(RED, null))
    r.radius = [6, 6, 6, 6]
    addShape(s, r)
    const before = render(s).data.slice()
    convertToPath(s, [r.id])
    const after = render(s).data
    let diff = 0
    for (let i = 3; i < after.length; i += 4) if (!!after[i] !== !!before[i]) diff++
    expect(diff).toBeLessThan(30)
    const e = makeEllipse(16, 16, 8, 8, makeAppearance(RED, null))
    addShape(s, e)
    expect(convertToPath(s, [e.id])).toBe(true)
    expect((getShape(s, e.id) as PathShape).subpaths[0]!.anchors).toHaveLength(4)
  })
})

describe('anclas', () => {
  function triangle() {
    const s = DocumentSession.create(32, 32)
    const p = makePolygon(16, 16, 10, 3, makeAppearance(RED, null))
    addShape(s, p)
    convertToPath(s, [p.id])
    return { s, id: p.id }
  }

  it('mover un ancla es un único paso y se deshace', () => {
    const { s, id } = triangle()
    const n = s.history.entries.length
    const d = new AnchorDrag(s, id, [{ subpath: 0, index: 0, part: 'p' }])
    d.moveBy(2, 0)
    d.moveBy(4, 0)
    d.end()
    expect(s.history.entries.length).toBe(n + 1)
    const sh = getShape(s, id) as PathShape
    // el ancla de esquina estaba sobre una línea de la rejilla (de una versión anterior): al moverla
    // se corrige al centro de un píxel, 0 + 4 → 4,5
    expect(sh.subpaths[0]!.anchors[0]!.p.x).toBeCloseTo(4.5)
    s.undo()
    expect((getShape(s, id) as PathShape).subpaths[0]!.anchors[0]!.p.x).toBeCloseTo(0)
  })

  it('un ancla de esquina que viene en una arista se corrige al centro del píxel al moverla', () => {
    const s = DocumentSession.create(32, 32)
    const corner = (x: number, y: number) => ({
      p: { x, y },
      in: null,
      out: null,
      type: 'corner' as const
    })
    const sh = makePath(
      [{ anchors: [corner(4, 4), corner(20, 4), corner(20, 12), corner(4, 12)], closed: true }],
      makeAppearance(RED, null)
    )
    addShape(s, sh)
    const d = new AnchorDrag(s, sh.id, [{ subpath: 0, index: 1, part: 'p' }])
    d.moveBy(3, 0)
    d.end()
    const an = (getShape(s, sh.id) as PathShape).subpaths[0]!.anchors
    expect(an[1]!.p.x).toBeCloseTo(23.5) // 20 + 3 → centro del píxel
    expect(an[1]!.p.y).toBeCloseTo(4.5)
    // las que no se mueven no se tocan
    expect(an[0]!.p).toEqual({ x: 4, y: 4 })
  })

  it('con `exact` un ancla cambia de fase (línea → centro) para quedar sobre una guía', () => {
    const { s, id } = triangle()
    const d = new AnchorDrag(s, id, [{ subpath: 0, index: 0, part: 'p' }])
    d.moveBy(4.5, 0, { x: true })
    d.end()
    const p = (getShape(s, id) as PathShape).subpaths[0]!.anchors[0]!.p
    expect(p.x).toBeCloseTo(4.5)
    expect(p.y).toBeCloseTo(-9.5) // la otra coordenada (6 en lienzo) también se corrige al centro, 6,5
  })

  it('editar un ancla de una forma paramétrica la convierte a trazado', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(2, 2, 10, 10, makeAppearance(RED, null))
    addShape(s, r)
    new AnchorDrag(s, r.id, [{ subpath: 0, index: 1, part: 'p' }]).end()
    expect(getShape(s, r.id)!.kind).toBe('path')
    s.undo()
    expect(getShape(s, r.id)!.kind).toBe('rect')
  })

  it('añadir ancla sobre un segmento, convertir y eliminar', () => {
    const { s, id } = triangle()
    const sh = getShape(s, id) as PathShape
    const a = sh.subpaths[0]!.anchors[0]!.p
    const b = sh.subpaths[0]!.anchors[1]!.p
    const mid = { x: (a.x + b.x) / 2 + sh.transform[4], y: (a.y + b.y) / 2 + sh.transform[5] }
    expect(addAnchorAt(s, id, mid.x, mid.y)).toBe(true)
    expect((getShape(s, id) as PathShape).subpaths[0]!.anchors).toHaveLength(4)
    expect(addAnchorAt(s, id, 0, 0)).toBe(false)
    expect(convertAnchor(s, { shapeId: id, subpath: 0, index: 1 }, true)).toBe(true)
    expect((getShape(s, id) as PathShape).subpaths[0]!.anchors[1]!.out).not.toBeNull()
    convertAnchor(s, { shapeId: id, subpath: 0, index: 1 }, false)
    expect((getShape(s, id) as PathShape).subpaths[0]!.anchors[1]!.out).toBeNull()
    expect(deleteAnchor(s, { shapeId: id, subpath: 0, index: 1 })).toBe(true)
    expect((getShape(s, id) as PathShape).subpaths[0]!.anchors).toHaveLength(3)
  })
})

describe('escalado con la caja', () => {
  it('un rectángulo escalado sigue siendo rectángulo con sus parámetros', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(4, 4, 8, 6, makeAppearance(RED, null))
    addShape(s, r)
    const box = shapesBox(s, [r.id])!
    const sc = new ShapeScale(s, [r.id], box)
    sc.scaleBy({ x: box.x, y: box.y }, 2, 2)
    sc.scaleBy({ x: box.x, y: box.y }, 3, 2)
    sc.end()
    const sh = getShape(s, r.id)!
    expect(sh.kind).toBe('rect')
    if (sh.kind === 'rect') {
      expect(sh.w).toBe(24)
      expect(sh.h).toBe(12)
      expect(sh.transform[4]).toBe(4)
    }
    s.undo()
    const back = getShape(s, r.id)!
    if (back.kind === 'rect') expect(back.w).toBe(8)
  })

  it('escalar con factor negativo voltea respecto al punto fijo', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(4, 4, 8, 6, makeAppearance(RED, null))
    addShape(s, r)
    const sc = new ShapeScale(s, [r.id], shapesBox(s, [r.id])!)
    sc.scaleBy({ x: 12, y: 4 }, -1, 1)
    sc.end()
    const sh = getShape(s, r.id)!
    expect(sh.transform[4]).toBe(12)
  })

  it('renderiza igual tras escalar 1:1', () => {
    const s = DocumentSession.create(32, 32)
    const e = makeEllipse(16, 16, 6, 5, makeAppearance(RED, null))
    addShape(s, e)
    const before = renderShape(e, 32, 32).data.slice()
    const sc = new ShapeScale(s, [e.id], shapesBox(s, [e.id])!)
    sc.scaleBy({ x: 10, y: 11 }, 1, 1)
    sc.end()
    expect(renderShape(getShape(s, e.id)!, 32, 32).data).toEqual(before)
  })
})

describe('anclas en el centro de los píxeles', () => {
  function triangle() {
    const s = DocumentSession.create(32, 32)
    const p = makePolygon(16, 16, 10, 3, makeAppearance(RED, null))
    addShape(s, p)
    convertToPath(s, [p.id])
    return { s, id: p.id }
  }

  const frac = (v: number) => Math.abs(v - Math.floor(v) - 0.5)
  const allCentered = (sh: PathShape) =>
    sh.subpaths.every((sp) => sp.anchors.every((a) => frac(a.p.x) < 1e-9 && frac(a.p.y) < 1e-9))

  it('arrastrar un ancla (también con desplazamientos fraccionarios) la deja en un centro o en la rejilla', () => {
    const { s, id } = triangle()
    for (const [dx, dy] of [
      [3, 5],
      [0.3, -0.4],
      [-7, 2]
    ] as const) {
      const d = new AnchorDrag(s, id, [{ subpath: 0, index: 1, part: 'p' }])
      d.moveBy(dx, dy)
      d.end()
      const a = (getShape(s, id) as PathShape).subpaths[0]!.anchors[1]!
      // un centro de píxel o, si el ancla ya estaba sobre una línea de la rejilla, otra línea
      const lattice = (v: number) => frac(v) < 1e-9 || Math.abs(v - Math.round(v)) < 1e-9
      expect(lattice(a.p.x)).toBe(true)
      expect(lattice(a.p.y)).toBe(true)
    }
  })

  it('los tiradores acompañan al ancla al centrarla', () => {
    const { s, id } = triangle()
    const sh = getShape(s, id) as PathShape
    const a0 = sh.subpaths[0]!.anchors[0]!
    a0.out = { x: a0.p.x + 5, y: a0.p.y }
    const d = new AnchorDrag(s, id, [{ subpath: 0, index: 0, part: 'p' }])
    d.moveBy(2, 3)
    d.end()
    const a = (getShape(s, id) as PathShape).subpaths[0]!.anchors[0]!
    expect(a.out!.x - a.p.x).toBeCloseTo(5) // la longitud del tirador no cambia
    expect(a.out!.y - a.p.y).toBeCloseTo(0)
  })

  it('añadir un ancla sobre un segmento (o puntos medios) crea anclas en centros', () => {
    const { s, id } = triangle()
    const sh = getShape(s, id) as PathShape
    const a0 = sh.subpaths[0]!.anchors[0]!
    const a1 = sh.subpaths[0]!.anchors[1]!
    expect(
      addAnchorAt(
        s,
        id,
        (a0.p.x + a1.p.x) / 2 + sh.transform[4],
        (a0.p.y + a1.p.y) / 2 + sh.transform[5],
        4
      )
    ).toBe(true)
    const after = getShape(s, id) as PathShape
    // sólo la nueva (índice 1) tiene que estar centrada
    expect(frac(after.subpaths[0]!.anchors[1]!.p.x)).toBeLessThan(1e-9)
    expect(frac(after.subpaths[0]!.anchors[1]!.p.y)).toBeLessThan(1e-9)
    centerAnchors(s, [id])
    expect(addMidAnchors(s, [id])).toBe(true)
    expect(allCentered(getShape(s, id) as PathShape)).toBe(true)
  })

  it('añadir un ancla con la pluma centra también las anclas que ya había (rect redondeado)', () => {
    const s = DocumentSession.create(64, 64)
    const r = makeRect(7, 9, 26, 20, makeAppearance(RED, null))
    r.radius = [4, 4, 4, 4]
    addShape(s, r)
    expect(addAnchorAt(s, r.id, 20, 9, 4)).toBe(true)
    expect(allCentered(getShape(s, r.id) as PathShape)).toBe(true)
    s.undo()
    expect(getShape(s, r.id)!.kind).toBe('rect')
  })

  it('«centrar anclas» arregla formas con anclas entre píxeles, es un paso y se deshace', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(4, 4, 10, 10, makeAppearance(RED, null))
    addShape(s, r)
    const n = s.history.entries.length
    expect(centerAnchors(s, [r.id])).toBe(true)
    expect(s.history.entries.length).toBe(n + 1)
    expect(allCentered(getShape(s, r.id) as PathShape)).toBe(true)
    expect(centerAnchors(s, [r.id])).toBe(false) // ya están centradas
    s.undo()
    expect(getShape(s, r.id)!.kind).toBe('rect')
  })
})

describe('convertir un rectángulo en trazado', () => {
  const pixels = (s: DocumentSession, id: string): string => {
    const r = renderShape(getShape(s, id)!, s.image.width, s.image.height)
    return r
      ? [...r.data]
          .filter((_, i) => i % 4 === 3)
          .map((v) => (v ? 1 : 0))
          .join('')
      : ''
  }

  it('lleva las anclas al centro de los píxeles sin cambiar el relleno', () => {
    for (const stroke of [null, color(0, 0, 255)]) {
      const s = DocumentSession.create(64, 64)
      const r = makeRect(7, 9, 26, 20, makeAppearance(RED, stroke))
      addShape(s, r)
      const before = pixels(s, r.id)
      convertToPath(s, [r.id])
      const sh = getShape(s, r.id) as PathShape
      for (const a of sh.subpaths[0]!.anchors) {
        expect(a.p.x - Math.floor(a.p.x)).toBeCloseTo(0.5)
        expect(a.p.y - Math.floor(a.p.y)).toBeCloseTo(0.5)
      }
      // el relleno es idéntico; el contorno de 1 px queda sobre el borde en vez de una fila fuera
      if (!stroke) expect(pixels(s, r.id)).toBe(before)
    }
  })

  it('un rectángulo redondeado apenas cambia al convertirlo', () => {
    const s = DocumentSession.create(64, 64)
    const r = makeRect(7, 9, 26, 20, makeAppearance(RED, null))
    r.radius = [4, 4, 4, 4]
    addShape(s, r)
    const before = pixels(s, r.id)
    convertToPath(s, [r.id])
    const after = pixels(s, r.id)
    let diff = 0
    for (let i = 0; i < after.length; i++) if (after[i] !== before[i]) diff++
    expect(diff).toBeLessThan(30)
  })
})

describe('trazados con las anclas en centros de píxel', () => {
  const alpha = (sh: PathShape) =>
    [...renderShape(sh, 32, 32)!.data].filter((_, i) => i % 4 === 3).map((v): number => (v ? 1 : 0))

  it('pintan también los píxeles que su contorno atraviesa (borde incluido en todos los lados)', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(4, 4, 10, 8, makeAppearance(RED, null))
    addShape(s, r)
    convertToPath(s, [r.id])
    const sh = getShape(s, r.id) as PathShape
    const px = alpha(sh)
    expect(px.reduce((a, b) => a + b, 0)).toBe(80) // 10 × 8, como el rectángulo
    expect(px[4 * 32 + 4]).toBe(1) // esquina superior izquierda
    expect(px[11 * 32 + 13]).toBe(1) // esquina inferior derecha
    expect(px[12 * 32 + 13]).toBe(0)
  })

  it('la caja de selección cubre los píxeles pintados', () => {
    const s = DocumentSession.create(32, 32)
    const r = makeRect(4, 4, 10, 8, makeAppearance(RED, null))
    addShape(s, r)
    convertToPath(s, [r.id])
    expect(shapesBox(s, [r.id])).toEqual({ x: 4, y: 4, w: 10, h: 8 })
  })

  it('añadir un ancla a un rectángulo redondeado no cambia el dibujo', () => {
    const s = DocumentSession.create(64, 64)
    const r = makeRect(7, 9, 26, 20, makeAppearance(RED, null))
    r.radius = [4, 4, 4, 4]
    addShape(s, r)
    convertToPath(s, [r.id])
    const before = alpha(getShape(s, r.id) as PathShape)
    expect(addAnchorAt(s, r.id, 20, 9.5, 4)).toBe(true)
    const after = alpha(getShape(s, r.id) as PathShape)
    expect(after).toEqual(before)
  })
})

describe('escalar un trazado en la rejilla de 1 px', () => {
  it('su caja coincide con los píxeles pintados', () => {
    const s = DocumentSession.create(64, 64)
    const r = makeRect(7, 9, 26, 20, makeAppearance(RED, null))
    r.radius = [4, 4, 4, 4]
    addShape(s, r)
    convertToPath(s, [r.id])
    const box = shapesBox(s, [r.id])!
    const sc = new ShapeScale(s, [r.id], box)
    // la caja nueva cae en píxeles enteros (con aristas a mitad de píxel las anclas pasan a las líneas de la rejilla)
    sc.scaleBy(
      { x: box.x, y: box.y },
      Math.round(box.w * 1.37) / box.w,
      Math.round(box.h * 1.21) / box.h
    )
    sc.end()
    const sh = getShape(s, r.id) as PathShape
    const b = pixelBounds(renderShapeRegion(sh, 64, 64))!
    expect(shapesBox(s, [r.id])).toEqual({ x: b.x, y: b.y, w: b.w, h: b.h })
  })
})

describe('escalar con la caja: proporcional en vivo, encajado al soltar', () => {
  const frac = (v: number) => Math.abs(v - Math.round(v * 2) / 2) > 1e-6
  function setup() {
    const s = DocumentSession.create(64, 64)
    const e = makeEllipse(20, 20, 9, 9, makeAppearance(RED, null))
    addShape(s, e)
    convertToPath(s, [e.id])
    const sh = () => getShape(s, e.id) as PathShape
    return { s, e, sh }
  }
  const anchors = (sh: PathShape) => sh.subpaths.flatMap((sp) => sp.anchors.map((a) => a.p))

  it('durante el arrastre las anclas guardan su posición proporcional, entre píxeles', () => {
    const { s, e, sh } = setup()
    const box = shapesBox(s, [e.id])!
    const sc = new ShapeScale(s, [e.id], box)
    sc.scaleBy({ x: box.x, y: box.y }, 1.37, 1.37, true)
    expect(anchors(sh()).some((p) => frac(p.x) || frac(p.y))).toBe(true)
    // volver al tamaño inicial en vivo recupera la forma original exacta: no se acumula pérdida
    sc.scaleBy({ x: box.x, y: box.y }, 1, 1, true)
    sc.end()
    expect(shapesBox(s, [e.id])).toEqual(box)
  })

  it('al soltar todas las anclas quedan en la rejilla de 1 px, cada una en su fase', () => {
    const { s, e, sh } = setup()
    const before = anchors(sh())
    const box = shapesBox(s, [e.id])!
    const sc = new ShapeScale(s, [e.id], box)
    sc.scaleBy({ x: box.x, y: box.y }, 1.37, 1.21, true)
    sc.end()
    const after = anchors(sh())
    after.forEach((p, i) => {
      for (const k of ['x', 'y'] as const) {
        // la fase (centro o línea) de cada ancla es la que tenía; el valor es entero + fase
        const phase = before[i]![k] - Math.floor(before[i]![k])
        expect(p[k] - Math.floor(p[k])).toBeCloseTo(phase, 9)
      }
    })
  })

  it('el cambio es un único paso de historial', () => {
    const { s, e } = setup()
    const box = shapesBox(s, [e.id])!
    const sc = new ShapeScale(s, [e.id], box)
    sc.scaleBy({ x: box.x, y: box.y }, 1.2, 1.2, true)
    sc.scaleBy({ x: box.x, y: box.y }, 1.5, 1.5, true)
    sc.end()
    expect(s.undo()).toBe('Escalar')
    expect(shapesBox(s, [e.id])).toEqual(box)
  })
})

describe('tiradores libres (subpíxel)', () => {
  it('arrastrar un tirador no lo ajusta al centro del píxel', () => {
    const s = DocumentSession.create(64, 64)
    const e = makeEllipse(40, 40, 9, 7, makeAppearance(RED, null))
    addShape(s, e)
    centerAnchors(s, [e.id])
    const before = { ...(getShape(s, e.id) as PathShape).subpaths[0]!.anchors[0]!.out! }
    const d = new AnchorDrag(s, e.id, [{ subpath: 0, index: 0, part: 'out' }])
    d.moveBy(1.3, 2.4)
    d.end()
    const a = (getShape(s, e.id) as PathShape).subpaths[0]!.anchors[0]!
    expect(a.out!.x).toBeCloseTo(before.x + 1.3, 9)
    expect(a.out!.y).toBeCloseTo(before.y + 2.4, 9)
  })
})

describe('contorno de 1 px de trazados', () => {
  const thin = (lines: ReturnType<typeof shapeLines>) => thinStroke(lines, true, 40, 40)
  const set = (c: Uint8Array | Uint8ClampedArray) =>
    new Set([...c].flatMap((v, i) => (v ? [i] : [])))

  it('un círculo Bézier da exactamente los píxeles del contorno de la elipse', () => {
    for (const r of [3, 5, 8, 12]) {
      const s = DocumentSession.create(40, 40)
      const e = makeEllipse(20, 20, r, r, makeAppearance(null, RED))
      addShape(s, e)
      const ref = render(s)
      const path = toPath({ ...e, rx: r - 0.5, ry: r - 0.5 })
      const got = set(thin(shapeLines(path)))
      const want = set(Uint8Array.from({ length: 1600 }, (_, i) => (ref.data[i * 4 + 3] ? 1 : 0)))
      expect([...got].sort((a, b) => a - b)).toEqual([...want].sort((a, b) => a - b))
    }
  })

  it('es local: un tramo del trazado pinta los mismos píxeles que dentro del trazado entero', () => {
    const e = makeEllipse(20, 20, 12, 12, makeAppearance(null, RED))
    const [whole] = shapeLines(toPath({ ...e, rx: 11.5, ry: 11.5 }))
    const full = set(thin([whole!]))
    const n = whole!.pts.length
    for (const [a, b] of [
      [0, n >> 1],
      [n >> 2, (3 * n) >> 2]
    ] as const) {
      const part = set(thin([{ pts: whole!.pts.slice(a, b + 1), closed: false }]))
      for (const px of part) expect(full.has(px)).toBe(true)
    }
  })
})

describe('una elipse convertida en trazado conserva sus píxeles', () => {
  it('relleno, contorno y ambos, con diámetros pares e impares', () => {
    // como las crea la herramienta: caja de w×h píxeles enteros con origen entero
    const boxes: [number, number][] = [
      [2, 2],
      [3, 3],
      [6, 6],
      [7, 7],
      [10, 10],
      [17, 17],
      [24, 24],
      [25, 25],
      [23, 13],
      [14, 21],
      [13, 8]
    ]
    for (const [w, h] of boxes) {
      for (const [fill, stroke] of [
        [RED, null],
        [null, RED],
        [RED, RED]
      ] as const) {
        const s = DocumentSession.create(40, 40)
        const e = makeEllipse(5 + w / 2, 4 + h / 2, w / 2, h / 2, makeAppearance(fill, stroke))
        addShape(s, e)
        const before = render(s).data.slice()
        convertToPath(s, [e.id])
        expect(render(s).data, `${w}×${h} ${!!fill}/${!!stroke}`).toEqual(before)
      }
    }
  })
})

describe('arrastrar anclas de una elipse', () => {
  it('mover un ancla y devolverla a su sitio no cambia ningún píxel (diámetro par e impar)', () => {
    for (const w of [24, 25]) {
      const s = DocumentSession.create(40, 40)
      const e = makeEllipse(5 + w / 2, 5 + w / 2, w / 2, w / 2, makeAppearance(RED, RED))
      addShape(s, e)
      const before = render(s).data.slice()
      const d = new AnchorDrag(s, e.id, [{ subpath: 0, index: 1, part: 'p' }])
      d.moveBy(0, 4)
      expect(render(s).data).not.toEqual(before)
      d.moveBy(0, 0)
      d.end()
      expect(render(s).data, `${w}`).toEqual(before)
    }
  })

  it('el ancla avanza de 1 px en 1 px y conserva su fase (centro de píxel o línea)', () => {
    // en un centro de píxel (n + 0,5)
    expect(snapAnchorAxis(3.5, 0)).toBe(3.5)
    expect(snapAnchorAxis(3.5, 0.4)).toBe(3.5)
    expect(snapAnchorAxis(3.5, 0.6)).toBe(4.5)
    expect(snapAnchorAxis(3.5, -0.6)).toBe(2.5)
    // en una línea de la rejilla (n)
    expect(snapAnchorAxis(3, 0)).toBe(3)
    expect(snapAnchorAxis(3, 0.4)).toBe(3)
    expect(snapAnchorAxis(3, 0.6)).toBe(4)
    expect(snapAnchorAxis(3, -0.6)).toBe(2)
  })

  it('mover un ancla en pasos de 1 px y devolverla restituye los píxeles originales', () => {
    for (const w of [24, 25]) {
      const s = DocumentSession.create(40, 40)
      const e = makeEllipse(5 + w / 2, 5 + w / 2, w / 2, w / 2, makeAppearance(RED, RED))
      addShape(s, e)
      const before = render(s).data.slice()
      const d = new AnchorDrag(s, e.id, [{ subpath: 0, index: 1, part: 'p' }])
      for (const dy of [0.5, 1, 1.5, 0.5, 0]) d.moveBy(0, dy)
      d.end()
      expect(render(s).data, `${w}`).toEqual(before)
    }
  })

  // Con anclas de 1 px cada una conserva su fase (centro de píxel o línea): un círculo que cambia de
  // paridad (24 → 25) ya no queda simétrico, como al redimensionar un mapa de bits. Se prueba la
  // simetría solo cuando la paridad se conserva.
  it('escalar con la caja a un tamaño de la misma paridad mantiene el círculo simétrico', () => {
    for (const [from, to] of [
      [24, 30],
      [25, 31],
      [24, 22],
      [25, 21]
    ] as const) {
      const s = DocumentSession.create(50, 50)
      const e = makeEllipse(
        5 + from / 2,
        5 + from / 2,
        from / 2,
        from / 2,
        makeAppearance(RED, RED)
      )
      addShape(s, e)
      convertToPath(s, [e.id])
      const sc = new ShapeScale(s, [e.id], { x: 5, y: 5, w: from, h: from })
      sc.scaleBy({ x: 5, y: 5 }, to / from, to / from)
      sc.end()
      const d = render(s).data
      const alpha = (x: number, y: number): number => d[(y * 50 + x) * 4 + 3]!
      let x0 = 50
      let x1 = -1
      let y0 = 50
      let y1 = -1
      for (let y = 0; y < 50; y++)
        for (let x = 0; x < 50; x++)
          if (alpha(x, y)) {
            x0 = Math.min(x0, x)
            x1 = Math.max(x1, x)
            y0 = Math.min(y0, y)
            y1 = Math.max(y1, y)
          }
      expect(x1 - x0 + 1, `${from}→${to} ancho`).toBe(to)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          expect(alpha(x, y), `${from}→${to} (${x},${y}) espejo X`).toBe(alpha(x0 + x1 - x, y))
          expect(alpha(x, y), `${from}→${to} (${x},${y}) espejo Y`).toBe(alpha(x, y0 + y1 - y))
        }
    }
  })

  it('arrastrar un tirador sin moverlo no cambia ningún píxel', () => {
    const s = DocumentSession.create(40, 40)
    const e = makeEllipse(17, 17, 12, 12, makeAppearance(RED, RED))
    addShape(s, e)
    const before = render(s).data.slice()
    const d = new AnchorDrag(s, e.id, [{ subpath: 0, index: 0, part: 'out' }])
    d.moveBy(0, 0)
    d.end()
    expect(render(s).data).toEqual(before)
  })
})

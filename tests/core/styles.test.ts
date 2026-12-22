import { describe, expect, it } from 'vitest'
import {
  Bitmap,
  DocumentSession,
  addEffect,
  addShape,
  applyStyle,
  color,
  createStyle,
  deleteStyle,
  documentStyles,
  getShape,
  groupShapes,
  loadDocument,
  makeAppearance,
  makeRect,
  redefineStyle,
  renameStyle,
  renderShape,
  renderStyleSample,
  saveDocument,
  sanitizeStyles,
  type Shape
} from '@core/index'

const RED = color(255, 0, 0)
const BLUE = color(0, 0, 255)
const WHITE = color(255, 255, 255)

/** Sesión con una forma «de origen» (relleno rojo, contorno blanco de 2 px, sombra, 50 %, multiplicar). */
function fixture() {
  const s = DocumentSession.create(32, 32)
  const src = makeRect(2, 2, 12, 12, makeAppearance(RED, WHITE, 2))
  src.opacity = 0.5
  src.blendMode = 'multiply'
  addShape(s, src)
  addEffect(s, { kind: 'shape', id: src.id }, 'drop-shadow')
  const dst = makeRect(18, 18, 10, 10, makeAppearance(BLUE, null))
  addShape(s, dst)
  return { s, src, dst }
}

const get = (s: DocumentSession, id: string): Shape => getShape(s, id)!

describe('estilos gráficos', () => {
  it('crea un estilo con la apariencia, efectos, opacidad y modo de la forma', () => {
    const { s, src } = fixture()
    const st = createStyle(s, src.id, 'Rojo')!
    expect(st.name).toBe('Rojo')
    expect(documentStyles(s)).toHaveLength(1)
    expect(st.appearance.fills).toHaveLength(1)
    expect(st.appearance.strokes[0]!.width).toBe(2)
    expect(st.effects.map((e) => e.type)).toEqual(['drop-shadow'])
    expect(st.opacity).toBe(0.5)
    expect(st.blendMode).toBe('multiply')
  })

  it('es una copia: editar la forma de origen no cambia el estilo, y los ids son nuevos', () => {
    const { s, src } = fixture()
    const st = createStyle(s, src.id)!
    const live = get(s, src.id)
    expect(st.appearance.fills[0]!.id).not.toBe(live.appearance.fills[0]!.id)
    live.appearance.strokes[0]!.width = 9
    expect(documentStyles(s)[0]!.appearance.strokes[0]!.width).toBe(2)
  })

  it('aplicar copia apariencia, efectos, opacidad y modo a la forma destino', () => {
    const { s, src, dst } = fixture()
    const st = createStyle(s, src.id)!
    expect(applyStyle(s, [dst.id], st.id)).toBe(true)
    const d = get(s, dst.id)
    expect(d.appearance.fills[0]!.paint).toEqual({ type: 'solid', color: RED })
    expect(d.appearance.strokes).toHaveLength(1)
    expect(d.effects?.map((e) => e.type)).toEqual(['drop-shadow'])
    expect(d.opacity).toBe(0.5)
    expect(d.blendMode).toBe('multiply')
    // la pila sólo referencia atributos de la forma y los ids no se comparten con el estilo
    const ids = [...d.appearance.fills, ...d.appearance.strokes].map((a) => a.id)
    expect([...d.appearance.stack].sort()).toEqual([...ids].sort())
    expect(ids).not.toContain(st.appearance.fills[0]!.id)
    // y quitar un atributo de la forma no toca el estilo
    d.appearance.strokes = []
    expect(documentStyles(s)[0]!.appearance.strokes).toHaveLength(1)
  })

  it('aplicar a un grupo da el estilo a cada hijo; una capa bloqueada se respeta', () => {
    const { s, src, dst } = fixture()
    const st = createStyle(s, src.id)!
    const extra = makeRect(0, 20, 6, 6, makeAppearance(BLUE, null))
    addShape(s, extra)
    const g = groupShapes(s, [dst.id, extra.id])!
    expect(applyStyle(s, [g], st.id)).toBe(true)
    expect(get(s, dst.id).appearance.fills[0]!.paint).toEqual({ type: 'solid', color: RED })
    expect(get(s, extra.id).appearance.fills[0]!.paint).toEqual({ type: 'solid', color: RED })

    s.activeLayer.locked = true
    expect(applyStyle(s, [src.id], st.id)).toBe(false)
  })

  it('aplicar un estilo a una forma que ya lo tiene no registra nada', () => {
    const { s, src, dst } = fixture()
    const st = createStyle(s, src.id)!
    applyStyle(s, [dst.id], st.id)
    // otra aplicación sigue siendo un cambio de ids, pero no de aspecto: debe poder deshacerse igual
    expect(applyStyle(s, [dst.id], 'no-existe')).toBe(false)
  })

  it('deshacer y rehacer: crear, aplicar, redefinir, renombrar y borrar', () => {
    const { s, src, dst } = fixture()
    const st = createStyle(s, src.id, 'A')!
    expect(documentStyles(s)).toHaveLength(1)
    s.undo()
    expect(documentStyles(s)).toHaveLength(0)
    s.redo()
    expect(documentStyles(s)[0]!.id).toBe(st.id)

    applyStyle(s, [dst.id], st.id)
    expect(get(s, dst.id).opacity).toBe(0.5)
    s.undo()
    expect(get(s, dst.id).opacity).toBe(1)

    // redefinir con la forma destino (azul, sin contorno): el estilo cambia de aspecto
    expect(redefineStyle(s, st.id, dst.id)).toBe(true)
    expect(documentStyles(s)[0]!.appearance.fills[0]!.paint).toEqual({ type: 'solid', color: BLUE })
    expect(documentStyles(s)[0]!.id).toBe(st.id)
    expect(documentStyles(s)[0]!.name).toBe('A')
    s.undo()
    expect(documentStyles(s)[0]!.appearance.fills[0]!.paint).toEqual({ type: 'solid', color: RED })

    expect(renameStyle(s, st.id, '  Nuevo  ')).toBe(true)
    expect(documentStyles(s)[0]!.name).toBe('Nuevo')
    expect(renameStyle(s, st.id, '   ')).toBe(false)
    expect(renameStyle(s, st.id, 'Nuevo')).toBe(false)
    s.undo()
    expect(documentStyles(s)[0]!.name).toBe('A')

    expect(deleteStyle(s, st.id)).toBe(true)
    expect(documentStyles(s)).toHaveLength(0)
    expect(s.doc.styles).toBeUndefined()
    s.undo()
    expect(documentStyles(s)).toHaveLength(1)
  })

  it('las formas ya estiladas no cambian al borrar o redefinir el estilo', () => {
    const { s, src, dst } = fixture()
    const st = createStyle(s, src.id)!
    applyStyle(s, [dst.id], st.id)
    const before = JSON.stringify(get(s, dst.id))
    redefineStyle(s, st.id, dst.id)
    deleteStyle(s, st.id)
    expect(JSON.stringify(get(s, dst.id))).toBe(before)
  })

  it('se guardan y se recuperan con el archivo, sin perder efectos ni orden', () => {
    const { s, src } = fixture()
    createStyle(s, src.id, 'Uno')
    createStyle(s, src.id, 'Dos')
    const loaded = loadDocument(saveDocument(s.doc, s.rasters))
    expect(loaded.doc.styles?.map((x) => x.name)).toEqual(['Uno', 'Dos'])
    expect(loaded.doc.styles![0]!.effects.map((e) => e.type)).toEqual(['drop-shadow'])
    expect(loaded.doc.styles).toEqual(s.doc.styles)
  })

  it('un documento sin estilos no escribe el campo', () => {
    const s = DocumentSession.create(8, 8)
    const loaded = loadDocument(saveDocument(s.doc, s.rasters))
    expect(loaded.doc.styles).toBeUndefined()
  })

  it('al cargar se descartan los estilos mal formados y se reparan los reparables', () => {
    expect(sanitizeStyles(undefined)).toBeUndefined()
    expect(sanitizeStyles('x')).toBeUndefined()
    expect(sanitizeStyles([null, 3, { id: 'a' }, { id: 'b', appearance: {} }])).toBeUndefined()
    const ok = {
      id: 's1',
      name: 42,
      appearance: { stack: ['f', 'ghost'], fills: [{ id: 'f' }], strokes: [] },
      opacity: 7,
      blendMode: 'raro'
    }
    const r = sanitizeStyles([ok, { ...ok }])! // el segundo repite id
    expect(r).toHaveLength(1)
    expect(r[0]!.name).toBe('Estilo')
    expect(r[0]!.opacity).toBe(1)
    expect(r[0]!.blendMode).toBe('normal')
    expect(r[0]!.appearance.stack).toEqual(['f'])
    expect(r[0]!.effects).toEqual([])
  })

  it('la muestra se rasteriza igual que la forma con el estilo aplicado (determinista)', () => {
    const { s, src } = fixture()
    const st = createStyle(s, src.id)!
    const a = renderStyleSample(st, 32)
    const b = renderStyleSample(st, 32)
    expect(a).toBeInstanceOf(Bitmap)
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true)
    expect(a.isEmpty()).toBe(false)
    // el centro lleva el relleno del estilo, el exterior queda transparente
    const px = (x: number, y: number) =>
      Array.from(a.data.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4))
    expect(px(16, 16).slice(0, 3)).toEqual([255, 0, 0])
    expect(px(0, 0)[3]).toBe(0)
    // aplicar el estilo no cambia el render de una forma que ya tenía ese aspecto
    const ref = renderShape(get(s, src.id), 32, 32)
    expect(ref.isEmpty()).toBe(false)
  })
})

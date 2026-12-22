// Estilos gráficos del documento (specs/05): crear desde una forma, aplicar a la selección,
// redefinir, renombrar y borrar. Todo pasa por una transacción deshacible; los estilos viajan en el
// `Snapshot` del historial junto con las capas.

import { Bitmap } from '../raster/bitmap'
import { renderShape } from '../render/shape'
import {
  type GraphicStyle,
  MAX_STYLES,
  MAX_STYLE_NAME,
  applyStyleToShape,
  firstLeaf,
  makeStyle
} from '../model/styles'
import { makeRect, type Shape } from '../model/shapes'
import type { ID } from '../model/types'
import type { DocumentSession } from '../session'
import { findShape } from './shapes'

/** Estilos del documento (lista vacía si no hay ninguno; no modifica el documento). */
export function documentStyles(s: DocumentSession): readonly GraphicStyle[] {
  return s.doc.styles ?? []
}

/** Formas sin grupos de las indicadas (los grupos aportan sus hijos) en capas no bloqueadas. */
function editableLeaves(s: DocumentSession, ids: ID[]): Shape[] {
  const out: Shape[] = []
  const walk = (sh: Shape): void => {
    if (sh.kind === 'group') sh.children.forEach(walk)
    else out.push(sh)
  }
  for (const id of ids) {
    const f = findShape(s, id)
    if (f && !f.layer.locked) walk(f.shape)
  }
  return out
}

/** Guarda la apariencia de la forma como estilo nuevo (con un grupo, la de su primera forma). */
export function createStyle(s: DocumentSession, shapeId: ID, name?: string): GraphicStyle | null {
  const f = findShape(s, shapeId)
  const leaf = f && firstLeaf(f.shape)
  if (!leaf || documentStyles(s).length >= MAX_STYLES) return null
  const st = makeStyle(name ?? `Estilo ${documentStyles(s).length + 1}`, leaf)
  const tx = s.begin('Nuevo estilo gráfico')
  s.doc.styles = [...documentStyles(s), st]
  tx.commit({ model: true })
  return st
}

/** Aplica el estilo a las formas (y a los hijos de los grupos); false si no cambió nada. */
export function applyStyle(s: DocumentSession, ids: ID[], styleId: ID): boolean {
  const st = documentStyles(s).find((x) => x.id === styleId)
  const leaves = st ? editableLeaves(s, ids) : []
  if (!st || !leaves.length) return false
  const tx = s.begin('Aplicar estilo')
  for (const sh of leaves) applyStyleToShape(sh, st)
  return tx.commit({ model: true })
}

/** Redefine el estilo con la apariencia actual de la forma. */
export function redefineStyle(s: DocumentSession, styleId: ID, shapeId: ID): boolean {
  const f = findShape(s, shapeId)
  const leaf = f && firstLeaf(f.shape)
  const i = documentStyles(s).findIndex((x) => x.id === styleId)
  if (!leaf || i < 0) return false
  const old = documentStyles(s)[i]!
  const next = makeStyle(old.name, leaf)
  next.id = old.id
  const tx = s.begin('Redefinir estilo gráfico')
  s.doc.styles = documentStyles(s).map((x, j) => (j === i ? next : x))
  return tx.commit({ model: true })
}

export function renameStyle(s: DocumentSession, styleId: ID, name: string): boolean {
  const clean = name.trim().slice(0, MAX_STYLE_NAME)
  const st = documentStyles(s).find((x) => x.id === styleId)
  if (!st || !clean || clean === st.name) return false
  const tx = s.begin('Renombrar estilo gráfico')
  s.doc.styles = documentStyles(s).map((x) => (x.id === styleId ? { ...x, name: clean } : x))
  return tx.commit({ model: true })
}

export function deleteStyle(s: DocumentSession, styleId: ID): boolean {
  if (!documentStyles(s).some((x) => x.id === styleId)) return false
  const tx = s.begin('Eliminar estilo gráfico')
  const rest = documentStyles(s).filter((x) => x.id !== styleId)
  if (rest.length) s.doc.styles = rest
  else delete s.doc.styles
  return tx.commit({ model: true })
}

/**
 * Muestra del estilo para el panel: un cuadrado de `size` px con el estilo aplicado, sobre fondo
 * transparente. Usa el mismo rasterizador que el lienzo, así que lo que se ve es lo que se aplica.
 */
export function renderStyleSample(style: GraphicStyle, size = 32): Bitmap {
  const m = Math.max(2, Math.round(size / 6))
  const sample = makeRect(m, m, size - 2 * m, size - 2 * m, style.appearance)
  applyStyleToShape(sample, style)
  const out = new Bitmap(size, size)
  const shape = renderShape(sample, size, size)
  out.data.set(shape.data)
  return out
}

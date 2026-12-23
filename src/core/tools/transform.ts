// Mover… (Intro con formas seleccionadas): desplazamiento, rotación y copias de la selección con
// vista previa. Todo el diálogo es un único paso de historial; cancelar no deja rastro.

import { multiply, translation } from '../geometry/geometry'
import { cloneShape, reIdShape } from '../model/shapes'
import type { Mat2D } from '../model/shapes'
import type { ID } from '../model/types'
import type { DocumentSession } from '../session'
import { findShape, layersOf } from './shapes'
import { shapesBox } from './paths'

export interface MoveParams {
  /** Desplazamiento en píxeles (vertical positivo = hacia abajo). */
  dx: number
  dy: number
  /** Rotación en grados alrededor del centro de la selección (positivo = antihorario). */
  rotation: number
  /** 0 = se mueven los originales; n > 0 = los originales se quedan y se crean n copias. */
  copies: number
}

/** Matriz del movimiento: gira alrededor de `center` y luego desplaza. */
export function moveMatrix(center: { x: number; y: number }, p: MoveParams): Mat2D {
  const a = (-p.rotation * Math.PI) / 180 // antihorario positivo, con el eje Y hacia abajo
  const c = Math.cos(a)
  const sn = Math.sin(a)
  const { x, y } = center
  const rot: Mat2D = [c, sn, -sn, c, x - c * x + sn * y, y - sn * x - c * y]
  return multiply(translation(p.dx, p.dy), rot)
}

export const isIdentityMove = (p: MoveParams): boolean =>
  p.dx === 0 && p.dy === 0 && p.rotation % 360 === 0

export class MoveTransform {
  private readonly tx
  private readonly ids: ID[]
  private readonly center: { x: number; y: number } | null
  /** Última copia creada de cada original (la selección tras duplicar). */
  private lastCopies: ID[] = []

  constructor(
    private readonly s: DocumentSession,
    ids: ID[]
  ) {
    this.ids = ids.filter((id) => {
      const f = findShape(s, id)
      return !!f && !f.layer.locked
    })
    const box = shapesBox(s, this.ids)
    this.center = box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : null
    this.tx = s.begin('Mover')
  }

  /** ¿Hay algo que mover (formas existentes y desbloqueadas)? */
  get usable(): boolean {
    return this.ids.length > 0 && !!this.center
  }

  /** Rehace la vista previa desde el estado original con los parámetros dados. */
  apply(p: MoveParams): void {
    this.tx.revert()
    this.lastCopies = []
    const copies = Math.max(0, Math.round(p.copies))
    // sin movimiento y sin copias no hay nada que hacer; con copias, se crean en el mismo sitio
    if (!this.center || (copies === 0 && isIdentityMove(p))) {
      this.s.emit({ imageId: this.s.activeImageId, dirty: null, structure: true, layerIds: [] })
      return
    }
    const m = moveMatrix(this.center, p)
    const touched: ID[] = []
    for (const id of this.ids) {
      const f = findShape(this.s, id)
      if (!f) continue
      touched.push(id)
      if (copies === 0) {
        f.shape.transform = multiply(m, f.shape.transform)
        continue
      }
      // cada copia es la anterior con el mismo movimiento: M, M², M³…
      let cum: Mat2D = m
      let last = id
      for (let k = 1; k <= copies; k++) {
        const c = cloneShape(f.shape)
        reIdShape(c)
        c.name = `${f.shape.name} copia`
        c.transform = multiply(cum, f.shape.transform)
        f.list.splice(f.index + k, 0, c)
        touched.push(c.id)
        last = c.id
        cum = multiply(m, cum)
      }
      this.lastCopies.push(last)
    }
    if (this.lastCopies.length) this.s.selectedShapes = [...this.lastCopies]
    this.s.emit({
      imageId: this.s.activeImageId,
      dirty: null,
      structure: true,
      layerIds: layersOf(this.s, touched)
    })
  }

  /** Confirma lo que se ve como un único paso de historial. */
  end(label?: string): boolean {
    if (label) this.tx.rename(label)
    return this.tx.commit({ model: true })
  }

  /** Descarta la vista previa: el documento queda como estaba y no hay paso de historial. */
  cancel(): void {
    this.tx.revert()
  }
}

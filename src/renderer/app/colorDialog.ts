// Selector de color único de la aplicación: cualquier cuadro de color lo abre con `openColorDialog`,
// indicando el elemento junto al que debe aparecer, el color actual y qué hacer con los cambios.
// Los cambios se aplican en vivo; Aceptar los confirma y Cancelar/Esc los deshace.

import { shallowRef } from 'vue'

export interface ColorDialogHandlers {
  /** Se llama con cada cambio de color (#RRGGBB o #RRGGBBAA, conservando el alfa inicial). */
  onChange: (hex: string) => void
  /** Aceptar: cierra los cambios en vivo (un paso de historial). */
  onEnd?: () => void
  /** Cancelar: restaura estado que no es del documento (el historial lo restaura el selector). */
  onRevert?: () => void
}

export interface ColorDialogRequest extends ColorDialogHandlers {
  /** Rectángulo (px de ventana) del elemento que lo abrió; el diálogo aparece junto a él. */
  anchor: { left: number; top: number; right: number; bottom: number } | null
  /** Color inicial: #RRGGBB o #RRGGBBAA. */
  color: string
}

export const colorDialog = shallowRef<ColorDialogRequest | null>(null)

export function openColorDialog(
  anchor: Element | null,
  color: string,
  handlers: ColorDialogHandlers
): void {
  const r = anchor?.getBoundingClientRect()
  colorDialog.value = {
    anchor: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null,
    color,
    ...handlers
  }
}

export function closeColorDialog(): void {
  colorDialog.value = null
}

/**
 * Muestreadores de color de la pantalla: cada visor registra el suyo sobre su escenario. El
 * cuentagotas del selector toma el color que muestra el lienzo bajo el cursor.
 */
export const stageSamplers = new WeakMap<
  Element,
  (clientX: number, clientY: number) => string | null
>()

/** Color (#RRGGBB) que muestra el lienzo en un punto de la ventana, o null si no hay lienzo. */
export function sampleScreenColor(clientX: number, clientY: number): string | null {
  // el fondo del selector cubre la ventana: se busca el escenario entre todos los elementos del punto
  let stage: Element | null = null
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    stage = el.closest('.pt-stage')
    if (stage) break
  }
  const sampler = stage ? stageSamplers.get(stage) : undefined
  return sampler ? sampler(clientX, clientY) : null
}

const RECENT_KEY = 'pixeltor.recentColors'
const RECENT_MAX = 24

/** Colores usados recientemente en el selector (#RRGGBB), el último primero. */
export const recentColors = shallowRef<string[]>(
  (() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })()
)

export function rememberColor(hex: string): void {
  const h = hex.slice(0, 7).toUpperCase()
  recentColors.value = [h, ...recentColors.value.filter((c) => c !== h)].slice(0, RECENT_MAX)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recentColors.value))
  } catch {
    /* sin almacenamiento: solo se pierde la lista */
  }
}

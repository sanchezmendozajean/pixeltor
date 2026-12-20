import type { Page } from '@playwright/test'

/** Píxel de lienzo bajo un punto de pantalla, leído de la barra de estado. */
export async function pixelAt(
  page: Page,
  x: number,
  y: number
): Promise<{ px: number; py: number }> {
  await page.mouse.move(x, y)
  const seg = page.locator('.pt-status .pt-seg[data-tip="Posición del cursor"]')
  const [px, py] = (await seg.locator('b').allInnerTexts()).map((t) => Number.parseInt(t, 10))
  return { px: px!, py: py! }
}

/**
 * Esquina superior izquierda (en px de pantalla) del píxel de lienzo que hay bajo (x, y).
 * Se busca el borde por bisección con la propia barra de estado, sin suponer dónde está el origen.
 */
export async function pixelCorner(
  page: Page,
  x: number,
  y: number,
  zoom: number
): Promise<{ x: number; y: number }> {
  const here = await pixelAt(page, x, y)
  const edge = async (axis: 'x' | 'y'): Promise<number> => {
    let lo = Math.floor((axis === 'x' ? x : y) - zoom - 1) // seguro en el píxel anterior
    let hi = Math.floor(axis === 'x' ? x : y) // en el píxel actual
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2)
      const p = await pixelAt(page, axis === 'x' ? mid : x, axis === 'y' ? mid : y)
      if ((axis === 'x' ? p.px : p.py) === (axis === 'x' ? here.px : here.py)) hi = mid
      else lo = mid
    }
    return hi
  }
  return { x: await edge('x'), y: await edge('y') }
}

import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pixelCorner } from './pixelGeometry'

// Regresiones de la Selección directa con zoom alto (un píxel de lienzo son decenas de px de pantalla):
// el marco es libre, un segmento sólo se agarra cerca y un ancla arranca con pocos px de pantalla.

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  const env = { ...process.env } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  app = await electron.launch({
    env,
    args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'pixeltor-e2e-'))}`]
  })
  page = await app.firstWindow()
  await page.getByTestId('welcome-32').click()
  await page.waitForSelector('.pt-stage canvas')
})

test.afterAll(async () => {
  await app.evaluate(({ app: electronApp }) => electronApp.exit(0))
})

/** Dibuja un rectángulo con la herramienta Rectángulo y deja la Selección directa activa. */
async function drawRect(fresh: boolean) {
  if (fresh) {
    await page.keyboard.press('Control+n')
    await page.getByRole('button', { name: 'Crear', exact: true }).click()
  }
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.keyboard.press('m')
  await page.mouse.move(cx - 60, cy - 60)
  await page.mouse.down()
  await page.mouse.move(cx + 60, cy + 60, { steps: 4 })
  await page.mouse.up()
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  const zoom =
    Number.parseInt(
      (await page.locator('.pt-viewport .pt-select.zoom').first().innerText()).replace(/\D/g, ''),
      10
    ) / 100
  // las anclas del rectángulo están en el centro del píxel; el centro del escenario no coincide
  // con un borde de píxel, así que el borde se mide con la barra de estado
  const corner = await pixelCorner(page, cx - 60, cy - 60, zoom)
  const anchor = { x: corner.x + zoom / 2, y: corner.y + zoom / 2 }
  await page.keyboard.press('a')
  const entries = (name: string | RegExp) => page.locator('.hist').getByRole('button', { name })
  return { cx, cy, zoom, anchor, entries }
}

test('el marco de la Selección directa es libre: no redondea al píxel', async () => {
  const { zoom, anchor, entries } = await drawRect(false)
  expect(zoom).toBeGreaterThan(12) // un píxel de lienzo debe ser mucho mayor que el margen usado
  const inside = Math.min(4, zoom / 4)
  const from = { x: anchor.x - 70, y: anchor.y - 70 }

  // el marco acaba unos px ANTES del ancla, aunque dentro de su mismo píxel: no la toma
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(anchor.x - inside, anchor.y - inside, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('Delete')
  await expect(entries(/Eliminar/)).toHaveCount(0)

  // el marco acaba unos px DESPUÉS del ancla: ahora sí la toma
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(anchor.x + inside, anchor.y + inside, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('Delete')
  await expect(entries('Eliminar ancla')).toHaveCount(1)
})

test('un segmento sólo se agarra a menos de 6 px de pantalla, aunque el zoom sea alto', async () => {
  const { zoom, anchor, cx, entries } = await drawRect(true)
  expect(zoom).toBeGreaterThan(12)
  // un píxel de lienzo por encima del borde superior: lejos en pantalla, pero dentro de la
  // tolerancia antigua (6 / zoom + 1 píxeles de imagen)
  const y = anchor.y - zoom
  await page.mouse.move(cx, y)
  await page.mouse.down()
  await page.mouse.move(cx + 10, y - 60, { steps: 5 })
  await page.mouse.up()
  await expect(entries('Curvar segmento')).toHaveCount(0)

  // pegado al segmento (3 px de pantalla) sí lo curva
  await page.mouse.click(cx, anchor.y + 60) // el marco anterior deseleccionó la forma
  await page.mouse.move(cx, anchor.y - 3)
  await page.mouse.down()
  await page.mouse.move(cx, anchor.y - 40, { steps: 6 })
  await page.mouse.up()
  await expect(entries('Curvar segmento')).toHaveCount(1)
})

test('un ancla empieza a moverse con pocos px de pantalla, sin cruzar un píxel de lienzo', async () => {
  const { zoom, anchor, entries } = await drawRect(true)
  expect(zoom).toBeGreaterThan(12)
  const dx = Math.min(6, zoom / 2 - 2) // menos que medio píxel de lienzo
  await page.mouse.move(anchor.x, anchor.y)
  await page.mouse.down()
  await page.mouse.move(anchor.x + dx, anchor.y, { steps: 3 })
  await page.mouse.up()
  await expect(entries('Mover ancla')).toHaveCount(1)
})

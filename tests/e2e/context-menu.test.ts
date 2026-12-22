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

// Menú contextual del lienzo con la Selección y la Selección directa.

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

test('clic derecho sobre una forma abre el menú contextual de la Selección', async () => {
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.keyboard.press('m')
  await page.mouse.move(cx - 60, cy - 60)
  await page.mouse.down()
  await page.mouse.move(cx + 60, cy + 60, { steps: 4 })
  await page.mouse.up()
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  const entries = (name: string | RegExp) => page.locator('.hist').getByRole('button', { name })

  // con la Selección activa y nada seleccionado, el clic derecho elige la forma y abre el menú
  await page.keyboard.press('v')
  await page.keyboard.press('Escape')
  await page.mouse.click(cx, cy, { button: 'right' })
  const convert = page.getByRole('menuitem', { name: 'Convertir en trazado' })
  await expect(convert).toBeVisible()
  // lo que dibujan las herramientas ya es un trazado: no hay nada que convertir
  await expect(convert).toHaveClass(/is-disabled/)

  // Esc lo cierra y el clic derecho no deja pasos de historial
  await page.keyboard.press('Escape')
  await expect(convert).toHaveCount(0)
  await expect(entries(/Mover|Escalar/)).toHaveCount(0)

  // una acción del menú actúa sobre la forma elegida
  await page.mouse.click(cx, cy, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Borrar' }).click()
  await expect(convert).toHaveCount(0)
  await expect(entries(/Eliminar/)).toHaveCount(1)
})

test('con otra herramienta el clic derecho no abre el menú de formas', async () => {
  await page.keyboard.press('b')
  const box = (await page.locator('.pt-stage').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Convertir en trazado' })).toHaveCount(0)
})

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

// Doble clic con la Selección sobre una forma suelta: modo aislamiento, como en Victoria.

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

test('doble clic sobre una forma la aísla y Esc sale del aislamiento', async () => {
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  // dos rectángulos separados
  await page.keyboard.press('m')
  await page.mouse.move(cx - 90, cy - 60)
  await page.mouse.down()
  await page.mouse.move(cx - 30, cy + 20, { steps: 4 })
  await page.mouse.up()
  await page.mouse.move(cx + 30, cy - 60)
  await page.mouse.down()
  await page.mouse.move(cx + 90, cy + 20, { steps: 4 })
  await page.mouse.up()

  await page.keyboard.press('v')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('isolation-bar')).toHaveCount(0)
  await page.mouse.dblclick(cx - 60, cy - 20)
  // la ruta va arriba a la izquierda: capa › forma
  const bar = page.getByTestId('isolation-bar')
  await expect(bar).toContainText('Rectángulo')
  const stage = (await page.locator('.pt-stage').boundingBox())!
  const at = (await bar.boundingBox())!
  expect(at.x - stage.x).toBeLessThan(40)
  expect(at.y - stage.y).toBeLessThan(40)

  // la otra forma ya no se puede elegir: un clic sobre ella no la selecciona, Supr no borra nada
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  const deleted = page.locator('.hist').getByRole('button', { name: 'Eliminar forma' })
  await page.mouse.click(cx + 60, cy - 20)
  await page.keyboard.press('Delete')
  await expect(deleted).toHaveCount(0)
  // un marco que cruza la otra forma tampoco la elige
  await page.mouse.move(cx + 20, cy - 80)
  await page.mouse.down()
  await page.mouse.move(cx + 100, cy + 40, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('Delete')
  await expect(deleted).toHaveCount(0)
  // la forma aislada sí
  await page.mouse.click(cx - 60, cy - 20)
  await page.keyboard.press('Delete')
  await expect(deleted).toHaveCount(1)
  await page.keyboard.press('Control+z')

  // la flecha de la ruta sale del aislamiento y deja la forma seleccionada
  await page.getByTestId('isolation-exit').click()
  await expect(bar).toHaveCount(0)
  await page.keyboard.press('Delete')
  await expect(deleted).toHaveCount(1)
  await page.keyboard.press('Control+z')

  // Esc también sale
  await page.mouse.dblclick(cx - 60, cy - 20)
  await expect(bar).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)

  // el doble clic en un lugar vacío también sale
  await page.mouse.dblclick(cx - 60, cy - 20)
  await expect(bar).toBeVisible()
  await page.mouse.dblclick(cx, cy + 90)
  await expect(bar).toHaveCount(0)
  // y sobre la otra forma (que en aislamiento no se puede elegir) también
  await page.mouse.dblclick(cx - 60, cy - 20)
  await expect(bar).toBeVisible()
  await page.mouse.dblclick(cx + 60, cy - 20)
  await expect(bar).toHaveCount(0)

  // con la Selección directa, el doble clic en un lugar vacío también sale del aislamiento
  await page.mouse.dblclick(cx - 60, cy - 20)
  await expect(bar).toBeVisible()
  await page.keyboard.press('a')
  await page.mouse.dblclick(cx, cy + 90)
  await expect(bar).toHaveCount(0)
  // y con ella el doble clic sobre una forma no aísla
  await page.mouse.dblclick(cx - 60, cy - 20)
  await expect(bar).toHaveCount(0)
})

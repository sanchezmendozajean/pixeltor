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

// Intro (principal y numérico) con formas seleccionadas abre Mover…: vista previa, copiar, duplicar.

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

test('Intro y Intro numérico abren Mover…; la vista previa mueve y Cancelar no deja rastro', async () => {
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.keyboard.press('m')
  await page.mouse.move(cx - 60, cy - 60)
  await page.mouse.down()
  await page.mouse.move(cx, cy, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('v')
  const dialog = page.getByTestId('transform-dialog')
  const posX = page.getByLabel('Posición X', { exact: true })
  const x0 = await posX.inputValue()
  const hist = page.locator('.hist')
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  const moved = hist.getByRole('button', { name: /Mover/ })

  // sin selección, Intro no abre nada
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)

  // Intro principal
  await page.mouse.click(cx - 30, cy - 30)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('move-h')).toBeFocused()
  await page.getByTestId('move-h').fill('7')
  await page.getByTestId('move-h').press('Tab')
  await expect(page.getByTestId('move-distance')).toHaveValue('7')
  // la vista previa ya movió la forma, sin paso de historial
  await page.locator('.pt-ptab', { hasText: 'Propiedades' }).click()
  await expect(posX).toHaveValue(String(Number(x0) + 7))
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  await expect(moved).toHaveCount(0)

  // Cancelar devuelve la forma a su sitio
  await page.getByTestId('transform-cancel').click()
  await expect(dialog).toHaveCount(0)
  await page.locator('.pt-ptab', { hasText: 'Propiedades' }).click()
  await expect(posX).toHaveValue(x0)

  // Intro del teclado numérico
  await page.keyboard.press('NumpadEnter')
  await expect(dialog).toBeVisible()
  // Esc también cancela
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('Aceptar es un único paso; Copiar y Duplicar crean copias', async () => {
  const dialog = page.getByTestId('transform-dialog')
  const hist = page.locator('.hist')
  await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
  const rows = page.locator('.layers .pt-srow', { hasText: 'Rectángulo' })
  await expect(rows).toHaveCount(1)

  await page.keyboard.press('Enter')
  await page.getByTestId('move-h').fill('5')
  await page.getByTestId('move-v').fill('3')
  await page.getByTestId('transform-ok').click()
  await expect(dialog).toHaveCount(0)
  await expect(hist.getByRole('button', { name: 'Mover', exact: true })).toHaveCount(1)
  await expect(rows).toHaveCount(1)

  // Copiar sin mover nada (todo a cero): la copia aparece en el mismo sitio
  await page.keyboard.press('Enter')
  await page.getByTestId('transform-copy').click()
  await expect(dialog).toHaveCount(0)
  await expect(rows).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(1)

  // Copiar: el original se queda y aparece una copia
  await page.keyboard.press('Enter')
  await page.getByTestId('move-h').fill('20')
  await page.getByTestId('transform-copy').click()
  await expect(dialog).toHaveCount(0)
  await expect(rows).toHaveCount(2)

  // Duplicar con 2 copias
  await page.keyboard.press('Enter')
  await page.getByTestId('transform-duplicate').check()
  await page.getByTestId('transform-copies').fill('2')
  await page.getByTestId('move-v').fill('10')
  await page.getByTestId('transform-ok').click()
  await expect(rows).toHaveCount(4)
  // deshacer devuelve el estado anterior de un solo paso
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(2)
})

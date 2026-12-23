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

// Selector de color con el diseño de Victoria: pestañas Color/Muestras, modelos CMYK y Gris,
// cuentagotas y «Agregar a Muestras».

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

const dialog = () => page.getByRole('dialog', { name: 'Selector de color' })

async function open() {
  await page.locator('.pt-fswidget__fill').dblclick()
  await expect(dialog()).toBeVisible()
}

test('modelos CMYK y Gris, pestañas y agregar a muestras (Cancelar conserva la muestra)', async () => {
  await open()
  const dlg = dialog()
  await dlg.getByLabel('Valor hexadecimal').fill('#FF0000')
  await dlg.getByLabel('Valor hexadecimal').press('Tab')

  // CMYK: rojo puro = 0 · 100 · 100 · 0
  await dlg.getByTestId('picker-model').selectOption('CMYK')
  await expect(dlg.locator('.row input[type=number]')).toHaveCount(4)
  await expect(dlg.locator('.row input[type=number]').nth(1)).toHaveValue('100')
  await expect(dlg.locator('.row input[type=number]').nth(3)).toHaveValue('0')
  // Gris: una sola fila
  await dlg.getByTestId('picker-model').selectOption('GRAY')
  await expect(dlg.locator('.row input[type=number]')).toHaveCount(1)
  await dlg.getByTestId('picker-model').selectOption('RGB')

  // pestaña de muestras: aún no hay la del color elegido
  await dlg.getByTestId('picker-tab-swatches').click()
  await expect(dlg.getByTestId('picker-library')).toBeVisible()
  const before = await dlg.getByTestId('picker-swatch').count()
  await dlg.getByTestId('picker-add-swatch').click()
  await expect(dlg.getByTestId('picker-swatch')).toHaveCount(before + 1)
  // Cancelar deshace el color pero no la muestra agregada
  await dlg.getByTestId('picker-cancel').click()
  await expect(dlg).toBeHidden()
  await open()
  await dialog().getByTestId('picker-tab-swatches').click()
  await expect(dialog().getByTestId('picker-swatch')).toHaveCount(before + 1)
  await page.screenshot({ path: 'test-results/color-picker-muestras.png' })
  await dialog().getByTestId('picker-tab-color').click()
  await page.screenshot({ path: 'test-results/color-picker-color.png' })
  await dialog().getByTestId('picker-ok').click()
  await expect(dialog()).toBeHidden()
})

test('el cuentagotas toma el color que muestra el lienzo', async () => {
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  // un rectángulo verde sobre el lienzo
  await page.keyboard.press('Escape')
  await open()
  await dialog().getByLabel('Valor hexadecimal').fill('#00AA00')
  await dialog().getByLabel('Valor hexadecimal').press('Tab')
  await dialog().getByTestId('picker-ok').click()
  await page.keyboard.press('m')
  await page.mouse.move(cx - 40, cy - 40)
  await page.mouse.down()
  await page.mouse.move(cx + 40, cy + 40, { steps: 4 })
  await page.mouse.up()
  // sin forma seleccionada (el selector recolorea la selección en vivo)
  await page.keyboard.press('v')
  await page.mouse.click(box.x + 20, box.y + box.height - 20)
  // otro color en el selector y el cuentagotas sobre el rectángulo
  await open()
  await dialog().getByLabel('Valor hexadecimal').fill('#123456')
  await dialog().getByLabel('Valor hexadecimal').press('Tab')
  await dialog().getByTestId('picker-eyedropper').click()
  await page.mouse.click(cx, cy)
  await expect(dialog()).toBeVisible()
  await expect(dialog().getByLabel('Valor hexadecimal')).toHaveValue(/00AA00/i)
  await dialog().getByTestId('picker-cancel').click()
})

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

// Paneles Contorno y Estilos gráficos de la columna de iconos.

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

/** Dibuja un rectángulo (queda seleccionado). Pulsar en el escenario cierra los paneles flotantes. */
async function drawRect(dx: number, dy: number) {
  const box = (await page.locator('.pt-stage').boundingBox())!
  const cx = box.x + box.width / 2 + dx
  const cy = box.y + box.height / 2 + dy
  await page.keyboard.press('m')
  await page.mouse.move(cx - 40, cy - 40)
  await page.mouse.down()
  await page.mouse.move(cx + 40, cy + 40, { steps: 4 })
  await page.mouse.up()
}

const openPanel = (name: string) =>
  page.locator(`nav.pt-iconcol > button[aria-label="${name}"]`).click()

/** Panel Contorno abierto sobre la selección; si la forma no tiene contorno, se le añade uno. */
async function strokePanel() {
  await openPanel('Contorno')
  const panel = page.getByTestId('stroke-panel')
  await expect(panel).toBeVisible()
  const add = panel.getByRole('button', { name: 'Añadir contorno' })
  if (await add.isVisible()) await add.click()
  return panel
}

test('Contorno: cambia el grosor de la selección y se deshace', async () => {
  await drawRect(-120, 0)
  const panel = await strokePanel()
  const width = panel.getByLabel('Grosor del contorno')
  await width.fill('6')
  await width.press('Enter')
  await width.blur()
  await expect(width).toHaveValue('6')
  await panel
    .getByRole('group', { name: 'Alineación' })
    .getByRole('button', { name: 'Dentro' })
    .click()
  await expect(panel.getByLabel('Desplazamiento')).toBeVisible()
  await panel
    .getByRole('group', { name: 'Esquinas' })
    .getByRole('button', { name: 'Redondas' })
    .click()
  await expect(panel.getByLabel('Límite de inglete')).toHaveCount(0)
  // Ctrl+Z deshace el último cambio (las esquinas) y deja el resto
  await page.keyboard.press('Control+z')
  await expect(
    panel.getByRole('group', { name: 'Esquinas' }).getByRole('button', { name: 'Inglete (punta)' })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(width).toHaveValue('6')
})

test('Estilos gráficos: guardar un estilo, aplicarlo a otra forma y renombrarlo', async () => {
  await page.keyboard.press('Control+n')
  await page.getByRole('button', { name: 'Crear', exact: true }).click()
  await drawRect(-120, 0)
  let panel = await strokePanel()
  const width = panel.getByLabel('Grosor del contorno')
  await width.fill('6')
  await width.press('Enter')
  await width.blur()
  await expect(width).toHaveValue('6')

  // guardar el estilo desde la forma seleccionada
  await openPanel('Estilos gráficos')
  const styles = page.getByTestId('styles-panel')
  await expect(styles.getByTestId('style-tile')).toHaveCount(0)
  await styles.getByRole('button', { name: 'Nuevo estilo gráfico desde la selección' }).click()
  await expect(styles.getByTestId('style-tile')).toHaveCount(1)
  await expect(styles.getByTestId('style-tile').first()).toHaveAttribute('aria-selected', 'true')

  // otra forma nace con el grosor por defecto; el estilo se lo cambia
  await drawRect(120, 0)
  panel = await strokePanel()
  await expect(panel.getByLabel('Grosor del contorno')).not.toHaveValue('6')
  await openPanel('Estilos gráficos')
  await page.getByTestId('style-tile').first().click()
  await openPanel('Contorno')
  await expect(page.getByTestId('stroke-panel').getByLabel('Grosor del contorno')).toHaveValue('6')

  // renombrar con doble clic
  await openPanel('Estilos gráficos')
  const tile = page.getByTestId('style-tile').first()
  await tile.dblclick()
  const input = page.getByTestId('style-name-input')
  await input.fill('Marco grueso')
  await input.press('Enter')
  await expect(tile).toHaveAttribute('title', 'Marco grueso')

  // eliminar
  await page
    .getByTestId('styles-panel')
    .getByRole('button', { name: 'Eliminar estilo gráfico' })
    .click()
  await expect(page.getByTestId('style-tile')).toHaveCount(0)
})

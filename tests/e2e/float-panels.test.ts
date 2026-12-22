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

// Paneles flotantes de la columna de iconos: se mueven por la cabecera, se redimensionan por los
// bordes, recuerdan su sitio y tamaño y no salen de la ventana.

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

const toggle = (name: string) =>
  page.locator(`nav.pt-iconcol > button[aria-label="${name}"]`).click()
const float = () => page.getByTestId('float-panel')

/** Caja del panel con coordenadas enteras: el ratón de Playwright acepta fracciones, Electron no. */
async function box() {
  const b = (await float().boundingBox())!
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    width: Math.round(b.width),
    height: Math.round(b.height)
  }
}

async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up()
}

test('se mueve por la cabecera y un clic suelto no lo desplaza', async () => {
  await toggle('Contorno')
  const b0 = await box()
  // clic sin arrastrar en la cabecera: se queda donde está
  await page.mouse.click(b0.x + 40, b0.y + 12)
  expect(await box()).toEqual(b0)
  await drag({ x: b0.x + 40, y: b0.y + 12 }, { x: b0.x - 100, y: b0.y + 60 })
  const b1 = await box()
  expect(Math.round(b1.x - b0.x)).toBe(-140)
  expect(Math.round(b1.y - b0.y)).toBe(48)
  expect(b1.width).toBe(b0.width)
  expect(b1.height).toBe(b0.height)
})

test('se redimensiona por las esquinas y los bordes, con tamaño mínimo', async () => {
  const b0 = await box()
  await float().locator('[data-grip="se"]').hover()
  await drag(
    { x: b0.x + b0.width - 1, y: b0.y + b0.height - 1 },
    { x: b0.x + b0.width - 1 + 60, y: b0.y + b0.height - 1 + 40 }
  )
  const b1 = await box()
  expect(Math.round(b1.width - b0.width)).toBe(60)
  expect(Math.round(b1.height - b0.height)).toBe(40)
  expect(b1.x).toBe(b0.x)
  // el borde izquierdo mueve el origen y deja fijo el derecho
  await drag({ x: b1.x, y: b1.y + b1.height / 2 }, { x: b1.x - 50, y: b1.y + b1.height / 2 })
  const b2 = await box()
  expect(Math.round(b2.width - b1.width)).toBe(50)
  expect(Math.round(b2.x + b2.width)).toBe(Math.round(b1.x + b1.width))
  // al encogerlo se detiene en el mínimo
  await drag({ x: b2.x, y: b2.y + b2.height / 2 }, { x: b2.x + 2000, y: b2.y + b2.height / 2 })
  expect((await box()).width).toBe(220)
})

test('recuerda su sitio y tamaño al cerrarlo y reabrirlo, y cada panel el suyo', async () => {
  const before = await box()
  await toggle('Contorno')
  await expect(float()).toHaveCount(0)
  await toggle('Contorno')
  expect(await box()).toEqual(before)
  // otro panel no hereda la posición de éste
  await toggle('Contorno')
  await toggle('Estilos gráficos')
  const other = await box()
  expect(other.x).not.toBe(before.x)
})

test('no se puede sacar de la ventana', async () => {
  if (!(await float().count())) await toggle('Estilos gráficos')
  const win = await page.evaluate(() => {
    const w = globalThis as unknown as { innerWidth: number; innerHeight: number }
    return { width: w.innerWidth, height: w.innerHeight }
  })
  const b0 = await box()
  await drag({ x: b0.x + 40, y: b0.y + 12 }, { x: -500, y: -500 })
  const b1 = await box()
  expect(b1.x).toBe(0)
  expect(b1.y).toBe(0)
  await drag({ x: b1.x + 40, y: b1.y + 12 }, { x: win.width + 500, y: win.height + 500 })
  const b2 = await box()
  expect(Math.round(b2.x + b2.width)).toBe(win.width)
  expect(Math.round(b2.y + b2.height)).toBe(win.height)
})

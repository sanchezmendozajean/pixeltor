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

async function openHelp(): Promise<void> {
  await page.getByRole('button', { name: 'Ayuda', exact: true }).click()
}

test('Ayuda › Buscar actualizaciones avisa dentro de la aplicación de que no se actualiza sola', async () => {
  // en desarrollo la aplicación no está empaquetada; el diálogo del sistema no debe aparecer
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { __native: number }
    g.__native = 0
    dialog.showMessageBox = (async () => {
      g.__native++
      return { response: 1, checkboxChecked: false }
    }) as typeof dialog.showMessageBox
  })
  await openHelp()
  await page.getByRole('menuitem', { name: 'Buscar actualizaciones…' }).click()
  const box = page.getByRole('alertdialog')
  await expect(box).toBeVisible()
  await expect(box).toContainText('Esta instalación no se actualiza sola')
  await expect(box.getByRole('button', { name: 'Abrir página de versiones' })).toBeVisible()
  // el botón por defecto tiene el foco, y Esc cierra el aviso como «Cerrar»
  await expect(box.getByRole('button', { name: 'Abrir página de versiones' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  // el botón «Cerrar» también lo cierra
  await openHelp()
  await page.getByRole('menuitem', { name: 'Buscar actualizaciones…' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await app.evaluate(() => (globalThis as unknown as { __native: number }).__native)).toBe(0)
})

test('buscar actualizaciones al iniciar se puede desactivar y se recuerda', async () => {
  await openHelp()
  const item = () => page.getByRole('menuitem', { name: 'Buscar actualizaciones al iniciar' })
  // la marca de verificación es el icono de la columna izquierda del elemento
  await expect(item().locator('.pt-mi__ic svg')).toHaveCount(1)
  await item().click()
  await openHelp()
  await expect(item().locator('.pt-mi__ic svg')).toHaveCount(0)
  const saved = await page.evaluate(() =>
    (
      globalThis as unknown as {
        pixeltor: { settings: { get(): Promise<{ autoUpdate: boolean }> } }
      }
    ).pixeltor.settings.get()
  )
  expect(saved.autoUpdate).toBe(false)
})

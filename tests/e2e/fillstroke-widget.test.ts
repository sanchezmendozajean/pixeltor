import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// El indicador de relleno/contorno de la barra de herramientas sigue a la forma seleccionada,
// también cuando se edita desde Propiedades (no solo al cambiar la selección).

test('el indicador de contorno refleja lo que se activa o desactiva en Propiedades', async () => {
  const env = { ...process.env } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    env,
    args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'pixeltor-e2e-'))}`]
  })
  try {
    const page = await app.firstWindow()
    await page.getByTestId('welcome-32').click()
    await page.waitForSelector('.pt-stage canvas')
    const box = (await page.locator('.pt-stage').boundingBox())!
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    await page.keyboard.press('m')
    await page.mouse.move(cx - 60, cy - 60)
    await page.mouse.down()
    await page.mouse.move(cx + 60, cy + 60, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.press('v')
    const face = page.locator('.pt-fswidget__face')
    await expect(face).not.toHaveClass(/is-none/)
    const check = page.locator('label.chk', { hasText: 'Contorno' }).locator('input').first()
    // sin contorno en la forma → el indicador pasa a «ninguno»
    if (await check.isChecked()) await check.click()
    await expect(face).toHaveClass(/is-none/)
    // con contorno otra vez → vuelve a mostrar el color
    await check.click()
    await expect(face).not.toHaveClass(/is-none/)
  } finally {
    await app.evaluate(({ app: a }) => a.exit(0))
  }
})

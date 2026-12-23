import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Ctrl+Mayús+8 trae la forma un nivel adelante y Ctrl+Mayús+9 la envía un nivel atrás.

test('Ctrl+Mayús+8 y Ctrl+Mayús+9 reordenan la forma seleccionada', async () => {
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
    for (const dx of [-60, 0]) {
      await page.mouse.move(cx + dx - 50, cy - 50)
      await page.mouse.down()
      await page.mouse.move(cx + dx + 50, cy + 50, { steps: 4 })
      await page.mouse.up()
    }
    await page.keyboard.press('v')
    await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
    const arranged = page.locator('.hist').getByRole('button', { name: 'Organizar' })
    // la forma de arriba queda seleccionada tras dibujarla: Ctrl+Mayús+9 la baja un nivel
    await page.keyboard.press('Control+Shift+9')
    await expect(arranged).toHaveCount(1)
    await page.keyboard.press('Control+Shift+8')
    await expect(arranged).toHaveCount(2)
  } finally {
    await app.evaluate(({ app: a }) => a.exit(0))
  }
})

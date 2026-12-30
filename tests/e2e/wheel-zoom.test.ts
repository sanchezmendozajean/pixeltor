import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Rueda del ratón: de 20 % en 20 %; con Alt, de 50 % en 50 %.

test('la rueda cambia el zoom de 20 en 20 y con Alt de 50 en 50', async () => {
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
    const percent = async () =>
      Number.parseInt(
        (await page.locator('.pt-viewport .pt-select.zoom').first().innerText()).replace(/\D/g, ''),
        10
      )
    await page.locator('.pt-stage').hover()
    const start = await percent()
    await page.mouse.wheel(0, -120)
    await expect.poll(percent).toBe((Math.floor(start / 20) + 1) * 20)
    const a = await percent()
    await page.keyboard.down('Alt')
    await page.mouse.wheel(0, -120)
    await expect.poll(percent).toBe((Math.floor(a / 50) + 1) * 50)
    const b = await percent()
    await page.mouse.wheel(0, 120)
    await expect.poll(percent).toBe((Math.ceil(b / 50) - 1) * 50)
    await page.keyboard.up('Alt')
  } finally {
    await app.evaluate(({ app: x }) => x.exit(0))
  }
})

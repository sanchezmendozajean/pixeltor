import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DocumentSession, addGuide, saveDocument } from '../../src/core/index'

test('doble clic en una guía abre el diálogo de posición y acepta expresiones', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pixeltor-e2e-'))
  const s = DocumentSession.create(32, 32, 'guias')
  addGuide(s, 'v', 16) // queda en 16,5, el centro del píxel 16
  const file = join(dir, 'guias.pixeltor')
  writeFileSync(file, saveDocument(s.doc, s.rasters))
  const env = { ...process.env } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    env,
    args: ['.', `--user-data-dir=${join(dir, 'data')}`, file]
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('.pt-stage canvas')
    await page.waitForTimeout(800)
    const box = (await page.locator('.pt-stage').first().boundingBox())!
    // la imagen está encajada y centrada: la guía en el píxel 16 de 32 va por su centro, medio píxel
    // a la derecha del centro horizontal de la imagen
    const zoom =
      Number.parseInt(
        (await page.locator('.pt-viewport .pt-select.zoom').first().innerText()).replace(/\D/g, ''),
        10
      ) / 100
    const x = box.x + box.width / 2 + zoom / 2
    const y = box.y + box.height / 2
    await page.mouse.dblclick(x, y)
    const input = page.getByTestId('guide-pos')
    await expect(input).toBeVisible()
    await expect(input).toHaveValue('16')
    await input.fill('100% - 10')
    await expect(page.locator('.pt-dialog .pt-hint').first()).toContainText('22')
    await input.press('Enter')
    await expect(input).toBeHidden()
    // segunda vez: la guía ya está en 22 (no en el centro); se busca con el menú de deshacer
    await page.keyboard.press('Control+z')
    await page.mouse.dblclick(x, y)
    await expect(page.getByTestId('guide-pos')).toHaveValue('16')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('guide-pos')).toBeHidden()
  } finally {
    await app.evaluate(({ app: a }) => a.exit(0))
  }
})

test('el diálogo de guía tiene equis, etiqueta a la izquierda, vista previa y copiar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pixeltor-e2e-'))
  const s = DocumentSession.create(32, 32, 'guias')
  addGuide(s, 'v', 16)
  const file = join(dir, 'guias.pixeltor')
  writeFileSync(file, saveDocument(s.doc, s.rasters))
  const env = { ...process.env } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await electron.launch({
    env,
    args: ['.', `--user-data-dir=${join(dir, 'data')}`, file]
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('.pt-stage canvas')
    await page.waitForTimeout(800)
    const box = (await page.locator('.pt-stage').first().boundingBox())!
    const zoom =
      Number.parseInt(
        (await page.locator('.pt-viewport .pt-select.zoom').first().innerText()).replace(/\D/g, ''),
        10
      ) / 100
    const x = box.x + box.width / 2 + zoom / 2
    const y = box.y + box.height / 2
    const input = page.getByTestId('guide-pos')
    const dialog = page.getByRole('dialog', { name: /Posición de la guía/ })

    // la etiqueta queda a la izquierda del campo, en la misma fila, y el campo no toca el borde
    await page.mouse.dblclick(x, y)
    await expect(input).toBeVisible()
    const label = (await page.locator('label[for="guide-pos"]').boundingBox())!
    const field = (await input.boundingBox())!
    const frame = (await dialog.boundingBox())!
    expect(label.x + label.width).toBeLessThanOrEqual(field.x)
    expect(Math.abs(label.y + label.height / 2 - (field.y + field.height / 2))).toBeLessThan(6)
    expect(field.x - frame.x).toBeGreaterThanOrEqual(16)
    expect(frame.x + frame.width - (field.x + field.width)).toBeGreaterThanOrEqual(16)

    // la equis cierra el modal
    await dialog.getByRole('button', { name: 'Cerrar' }).click()
    await expect(input).toBeHidden()

    // vista previa: la guía se mueve al escribir y vuelve al cancelar, sin dejar historial
    await page.mouse.dblclick(x, y)
    await input.fill('20')
    await page.getByTestId('guide-preview').check()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await page.mouse.dblclick(x, y)
    await expect(input).toHaveValue('16')

    // copiar: la guía original se queda y aparece otra en la posición escrita
    await input.fill('20')
    await page.getByTestId('guide-copy').click()
    await expect(input).toBeHidden()
    await page.locator('.pt-ptab', { hasText: 'Historial' }).click()
    await expect(page.locator('.hist').getByRole('button', { name: 'Duplicar guía' })).toHaveCount(
      1
    )
    await expect(page.locator('.hist').getByRole('button', { name: 'Mover guía' })).toHaveCount(0)
    await page.mouse.dblclick(x, y)
    await expect(input).toHaveValue('16')
    await page.keyboard.press('Escape')
    await page.mouse.dblclick(x + 4 * zoom, y)
    await expect(input).toHaveValue('20')
  } finally {
    await app.evaluate(({ app: a }) => a.exit(0))
  }
})

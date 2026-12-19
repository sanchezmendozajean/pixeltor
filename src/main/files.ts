// Archivos del documento: abrir, guardar de forma atómica, exportar y autoguardado/recuperación.
// Todo el acceso al disco ocurre aquí; el renderer solo ve la API tipada del preload (regla 7).

import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { unzipSync } from 'fflate'
import { addRecent, openDialogDir, rememberOpenDir, removeRecent } from './settings'
import { IPC, type CloseChoice, type OpenedFile, type RecoveryEntry } from '@shared/ipc'

const PIXELTOR_FILTER = { name: 'Documento de Pixeltor', extensions: ['pixeltor'] }
const PNG_FILTER = { name: 'Imagen PNG', extensions: ['png'] }
const GIF_FILTER = { name: 'GIF animado', extensions: ['gif'] }

function recoveryDir(): string {
  return join(app.getPath('userData'), 'recovery')
}

/** Los ids de documento solo pueden ser alfanuméricos: se usan como nombre de archivo. */
function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '')
}

function ensureExt(path: string, ext: string): string {
  return extname(path).toLowerCase() === ext ? path : `${path}${ext}`
}

/** Guardado atómico: .tmp + rename, conservando el guardado anterior como .bak. */
export async function writeAtomic(
  path: string,
  bytes: Uint8Array,
  keepBackup: boolean
): Promise<void> {
  const tmp = `${path}.tmp`
  await writeFile(tmp, bytes)
  if (keepBackup) {
    try {
      await stat(path)
      await copyFile(path, `${path}.bak`)
    } catch {
      // no existía: nada que respaldar
    }
  }
  await rename(tmp, path)
}

function parentOf(e: Electron.IpcMainInvokeEvent): BrowserWindow | undefined {
  return BrowserWindow.fromWebContents(e.sender) ?? undefined
}

const THUMB_ENTRY = 'thumbnails/document.png'
const MAX_PLAIN_IMAGE = 2 * 1024 * 1024

/** Miniatura de un archivo como data URL: la incrustada en .pixeltor, o la propia imagen (PNG/GIF). */
async function thumbnailOf(path: string): Promise<string | null> {
  try {
    const ext = extname(path).toLowerCase()
    const buf = await readFile(path)
    let bytes: Uint8Array | undefined
    let mime = 'image/png'
    if (ext === '.pixeltor') {
      bytes = unzipSync(buf, { filter: (f) => f.name === THUMB_ENTRY })[THUMB_ENTRY]
    } else if ((ext === '.png' || ext === '.gif') && buf.byteLength <= MAX_PLAIN_IMAGE) {
      bytes = buf
      mime = ext === '.gif' ? 'image/gif' : 'image/png'
    }
    return bytes ? `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` : null
  } catch {
    return null
  }
}

export function registerFileHandlers(): void {
  ipcMain.handle(IPC.fileThumbnails, (_e, paths: string[]) =>
    Promise.all(paths.filter((p) => typeof p === 'string').map(thumbnailOf))
  )

  ipcMain.handle(IPC.fileOpen, async (e, path?: string): Promise<OpenedFile | null> => {
    let target = path
    if (!target) {
      const win = parentOf(e)
      const opts: Electron.OpenDialogOptions = {
        defaultPath: openDialogDir(),
        filters: [PIXELTOR_FILTER, PNG_FILTER, GIF_FILTER],
        properties: ['openFile']
      }
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      if (r.canceled || !r.filePaths[0]) return null
      target = r.filePaths[0]
    }
    let buf: Buffer
    try {
      buf = await readFile(target)
    } catch (err) {
      if (path) await removeRecent(path)
      throw err
    }
    await addRecent(target)
    await rememberOpenDir(target)
    return { path: target, bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) }
  })

  ipcMain.handle(
    IPC.fileSave,
    async (e, req: { path: string | null; suggestedName: string; bytes: Uint8Array }) => {
      let target = req.path
      if (!target) {
        const win = parentOf(e)
        const opts: Electron.SaveDialogOptions = {
          defaultPath: `${req.suggestedName}.pixeltor`,
          filters: [PIXELTOR_FILTER]
        }
        const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
        if (r.canceled || !r.filePath) return null
        target = ensureExt(r.filePath, '.pixeltor')
      }
      await writeAtomic(target, req.bytes, true)
      await addRecent(target)
      return target
    }
  )

  ipcMain.handle(
    IPC.fileExport,
    async (e, req: { path: string | null; suggestedName: string; bytes: Uint8Array }) => {
      let target = req.path
      if (!target) {
        const win = parentOf(e)
        const opts: Electron.SaveDialogOptions = {
          defaultPath: `${req.suggestedName}.png`,
          filters: [PNG_FILTER]
        }
        const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
        if (r.canceled || !r.filePath) return null
        target = ensureExt(r.filePath, '.png')
      }
      await writeAtomic(target, req.bytes, false)
      return target
    }
  )

  ipcMain.handle(
    IPC.fileOpenMany,
    async (e, filterName: string, extensions: string[]): Promise<OpenedFile[]> => {
      const win = parentOf(e)
      const exts = extensions.map((x) => x.replace(/[^A-Za-z0-9]/g, ''))
      const opts: Electron.OpenDialogOptions = {
        defaultPath: openDialogDir(),
        filters: [{ name: filterName, extensions: exts }],
        properties: ['openFile', 'multiSelections']
      }
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      if (r.canceled) return []
      if (r.filePaths[0]) await rememberOpenDir(r.filePaths[0])
      return Promise.all(
        r.filePaths.map(async (path) => {
          const buf = await readFile(path)
          return { path, bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) }
        })
      )
    }
  )

  ipcMain.handle(
    IPC.fileExportSet,
    async (
      e,
      req: {
        path: string | null
        suggestedName: string
        ext: string
        filterName: string
        files: { suffix: string; bytes: Uint8Array }[]
      }
    ) => {
      // la extensión sólo puede ser alfanumérica: se usa como parte del nombre de archivo
      const ext = req.ext.replace(/[^A-Za-z0-9]/g, '')
      let target = req.path
      if (!target) {
        const win = parentOf(e)
        const opts: Electron.SaveDialogOptions = {
          defaultPath: `${req.suggestedName}.${ext}`,
          filters: [{ name: req.filterName, extensions: [ext] }]
        }
        const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
        if (r.canceled || !r.filePath) return null
        target = ensureExt(r.filePath, `.${ext}`)
      }
      const base = target.slice(0, target.length - extname(target).length)
      for (const f of req.files) {
        // el sufijo no puede contener separadores de ruta
        const suffix = f.suffix.replace(/[\\/]/g, '_')
        await writeAtomic(`${base}${suffix}`, f.bytes, false)
      }
      return target
    }
  )

  ipcMain.handle(IPC.paletteImport, async (e): Promise<OpenedFile | null> => {
    const win = parentOf(e)
    const opts: Electron.OpenDialogOptions = {
      filters: [{ name: 'Paleta', extensions: ['gpl', 'pal', 'hex', 'png'] }],
      properties: ['openFile']
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    const buf = await readFile(r.filePaths[0])
    return {
      path: r.filePaths[0],
      bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    }
  })

  ipcMain.handle(
    IPC.paletteExport,
    async (
      e,
      req: { suggestedName: string; bytes: Record<'gpl' | 'pal' | 'hex' | 'png', Uint8Array> }
    ) => {
      const win = parentOf(e)
      const opts: Electron.SaveDialogOptions = {
        defaultPath: `${req.suggestedName}.gpl`,
        filters: [
          { name: 'GIMP (.gpl)', extensions: ['gpl'] },
          { name: 'JASC (.pal)', extensions: ['pal'] },
          { name: 'Hex (.hex)', extensions: ['hex'] },
          { name: 'PNG (1 px por color)', extensions: ['png'] }
        ]
      }
      const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (r.canceled || !r.filePath) return null
      const ext = extname(r.filePath).slice(1).toLowerCase() as keyof typeof req.bytes
      const bytes = req.bytes[ext] ?? req.bytes.gpl
      const target = req.bytes[ext] ? r.filePath : ensureExt(r.filePath, '.gpl')
      await writeAtomic(target, bytes, false)
      return target
    }
  )

  ipcMain.handle(IPC.confirmClose, async (e, name: string): Promise<CloseChoice> => {
    const win = parentOf(e)
    // Orden de botones propio de cada plataforma: en Windows «Guardar» va primero.
    const labels = ['Guardar', 'No guardar', 'Cancelar']
    const opts: Electron.MessageBoxOptions = {
      type: 'question',
      buttons: labels,
      defaultId: 0,
      cancelId: 2,
      noLink: true,
      title: 'Pixeltor',
      message: `¿Guardar los cambios de «${name}»?`,
      detail: 'Si no los guardas, se perderán.'
    }
    const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    return (['save', 'discard', 'cancel'] as const)[r.response] ?? 'cancel'
  })

  // ----- Autoguardado y recuperación (specs/11) -----
  ipcMain.handle(
    IPC.autosaveWrite,
    async (_e, docId: string, name: string, bytes: Uint8Array): Promise<void> => {
      const id = safeId(docId)
      if (!id) return
      await mkdir(recoveryDir(), { recursive: true })
      await writeFile(join(recoveryDir(), `${id}.json`), JSON.stringify({ name }), 'utf8')
      await writeAtomic(join(recoveryDir(), `${id}.pixeltor`), bytes, false)
    }
  )
  ipcMain.handle(IPC.autosaveRemove, async (_e, docId: string): Promise<void> => {
    const id = safeId(docId)
    if (!id) return
    await rm(join(recoveryDir(), `${id}.pixeltor`), { force: true })
    await rm(join(recoveryDir(), `${id}.json`), { force: true })
  })
  ipcMain.handle(IPC.autosaveList, async (): Promise<RecoveryEntry[]> => {
    let names: string[]
    try {
      names = await readdir(recoveryDir())
    } catch {
      return []
    }
    const out: RecoveryEntry[] = []
    for (const f of names.filter((n) => n.endsWith('.pixeltor'))) {
      const docId = basename(f, '.pixeltor')
      try {
        const st = await stat(join(recoveryDir(), f))
        let name = docId
        try {
          name = (
            JSON.parse(await readFile(join(recoveryDir(), `${docId}.json`), 'utf8')) as {
              name: string
            }
          ).name
        } catch {
          // sin metadatos: se usa el id
        }
        out.push({ docId, name, mtime: st.mtimeMs, size: st.size })
      } catch {
        // archivo desaparecido entre listar y leer
      }
    }
    return out.sort((a, b) => b.mtime - a.mtime)
  })
  ipcMain.handle(IPC.autosaveRead, async (_e, docId: string): Promise<Uint8Array | null> => {
    try {
      const buf = await readFile(join(recoveryDir(), `${safeId(docId)}.pixeltor`))
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    } catch {
      return null
    }
  })
}

/**
 * Cierre con confirmación: la ventana no se cierra hasta que el renderer, que conoce los
 * documentos con cambios, responda con `closeDecision(true)`.
 */
export function guardWindowClose(win: BrowserWindow): void {
  let confirmed = false
  win.on('close', (e) => {
    if (confirmed) return
    e.preventDefault()
    win.webContents.send(IPC.beforeClose)
  })
  ipcMain.on(IPC.closeDecision, (event, close: boolean) => {
    if (BrowserWindow.fromWebContents(event.sender) !== win || !close) return
    confirmed = true
    win.close()
  })
}

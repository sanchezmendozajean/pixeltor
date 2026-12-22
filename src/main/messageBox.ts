// Avisos con botones. Se muestran dentro de la aplicación (con el estilo de Pixeltor) y no con el
// diálogo del sistema; sólo si no hay ventana lista se recurre al diálogo nativo.
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC, type MessageBoxRequest } from '@shared/ipc'

export interface MessageOptions {
  type: MessageBoxRequest['type']
  message: string
  detail?: string
  buttons: string[]
  defaultId?: number
  /** Botón que equivale a cerrar el aviso; por defecto, el último. */
  cancelId?: number
}

interface Pending {
  sender: Electron.WebContents
  buttons: number
  cancelId: number
  resolve: (response: number) => void
}

const pending = new Map<number, Pending>()
let nextId = 1
let listening = false

function listen(): void {
  if (listening) return
  listening = true
  ipcMain.on(IPC.messageBoxAnswer, (e, id: unknown, response: unknown) => {
    const p = typeof id === 'number' ? pending.get(id) : undefined
    if (!p || p.sender !== e.sender) return
    pending.delete(id as number)
    const n = typeof response === 'number' ? Math.trunc(response) : -1
    p.resolve(n >= 0 && n < p.buttons ? n : p.cancelId)
  })
}

/** Muestra el aviso y devuelve el índice del botón elegido. */
export async function showMessage(
  win: BrowserWindow | undefined,
  opts: MessageOptions
): Promise<{ response: number }> {
  const cancelId = opts.cancelId ?? opts.buttons.length - 1
  const defaultId = opts.defaultId ?? 0
  if (!win || win.isDestroyed() || win.webContents.isLoading()) {
    const box: Electron.MessageBoxOptions = {
      type: opts.type,
      buttons: opts.buttons,
      defaultId,
      cancelId,
      noLink: true,
      title: 'Pixeltor',
      message: opts.message,
      ...(opts.detail ? { detail: opts.detail } : {})
    }
    const r =
      win && !win.isDestroyed()
        ? await dialog.showMessageBox(win, box)
        : await dialog.showMessageBox(box)
    return { response: r.response }
  }
  listen()
  const id = nextId++
  const sender = win.webContents
  return new Promise((resolve) => {
    const onClosed = (): void => {
      pending.delete(id)
      resolve({ response: cancelId })
    }
    pending.set(id, {
      sender,
      buttons: opts.buttons.length,
      cancelId,
      resolve: (response) => {
        win.removeListener('closed', onClosed)
        resolve({ response })
      }
    })
    win.once('closed', onClosed)
    const req: MessageBoxRequest = {
      id,
      type: opts.type,
      message: opts.message,
      buttons: opts.buttons,
      defaultId,
      cancelId,
      ...(opts.detail ? { detail: opts.detail } : {})
    }
    sender.send(IPC.messageBox, req)
  })
}

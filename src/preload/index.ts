import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import { IPC, type MessageBoxRequest, type PixeltorApi, type Settings } from '@shared/ipc'

const api: PixeltorApi = {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke(IPC.appVersion) as Promise<string>,
  takePendingOpen: () => ipcRenderer.invoke(IPC.pendingOpen) as Promise<string[]>,
  onOpenPaths: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, paths: string[]) => handler(paths)
    ipcRenderer.on(IPC.openPaths, listener)
    return () => ipcRenderer.removeListener(IPC.openPaths, listener)
  },
  ui: { setScale: (factor) => webFrame.setZoomFactor(factor) },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet) as Promise<Settings>,
    set: (patch) => ipcRenderer.invoke(IPC.settingsSet, patch) as Promise<Settings>
  },
  files: {
    pathOf: (file) => webUtils.getPathForFile(file),
    open: (path) => ipcRenderer.invoke(IPC.fileOpen, path),
    thumbnails: (paths) => ipcRenderer.invoke(IPC.fileThumbnails, paths),
    openMany: (name, exts) => ipcRenderer.invoke(IPC.fileOpenMany, name, exts),
    save: (req) => ipcRenderer.invoke(IPC.fileSave, req),
    exportPng: (req) => ipcRenderer.invoke(IPC.fileExport, req),
    exportSet: (req) => ipcRenderer.invoke(IPC.fileExportSet, req)
  },
  palettes: {
    import: () => ipcRenderer.invoke(IPC.paletteImport),
    export: (req) => ipcRenderer.invoke(IPC.paletteExport, req)
  },
  updates: { check: () => ipcRenderer.invoke(IPC.updatesCheck) },
  dialogs: {
    confirmClose: (name) => ipcRenderer.invoke(IPC.confirmClose, name)
  },
  autosave: {
    write: (docId, name, bytes) => ipcRenderer.invoke(IPC.autosaveWrite, docId, name, bytes),
    remove: (docId) => ipcRenderer.invoke(IPC.autosaveRemove, docId),
    list: () => ipcRenderer.invoke(IPC.autosaveList),
    read: (docId) => ipcRenderer.invoke(IPC.autosaveRead, docId)
  },
  onBeforeClose: (handler) => {
    const listener = () => handler()
    ipcRenderer.on(IPC.beforeClose, listener)
    return () => ipcRenderer.removeListener(IPC.beforeClose, listener)
  },
  closeDecision: (close) => ipcRenderer.send(IPC.closeDecision, close),
  onMessageBox: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, req: MessageBoxRequest) => handler(req)
    ipcRenderer.on(IPC.messageBox, listener)
    return () => ipcRenderer.removeListener(IPC.messageBox, listener)
  },
  answerMessageBox: (id, response) => ipcRenderer.send(IPC.messageBoxAnswer, id, response)
}

contextBridge.exposeInMainWorld('pixeltor', api)

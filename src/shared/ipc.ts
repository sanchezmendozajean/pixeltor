// Contrato IPC tipado entre main, preload y renderer.

import type { SavedWorkspace } from './workspaces'

export type ThemeId = 'oscuro' | 'gris' | 'claro'

export interface Settings {
  theme: ThemeId
  /** Columnas de la barra de herramientas. */
  toolbarColumns: 1 | 2
  /** Atajos personalizados: id de acción → atajo canónico ('' = sin atajo). */
  shortcuts: Record<string, string>
  /** Escala de la interfaz (1 = 100 %). */
  uiScale: number
  /** Espacios de trabajo creados por el usuario (los integrados no se guardan). */
  workspaces: SavedWorkspace[]
  /** Espacio de trabajo con el que arranca la ventana. */
  activeWorkspace: string
  /** Buscar actualizaciones al iniciar (sólo instaladores que se actualizan solos). */
  autoUpdate: boolean
  /** Documentos abiertos o guardados recientemente (el más reciente primero). */
  recentFiles: string[]
  /** Carpeta del último archivo abierto con el diálogo Abrir ('' = la del sistema). */
  lastOpenDir: string
}

/** Máximo de documentos recientes que se recuerdan. */
export const MAX_RECENT = 10

export const UI_SCALES = [0.9, 1, 1.1, 1.25, 1.5] as const

export const DEFAULT_SETTINGS: Settings = {
  theme: 'oscuro',
  toolbarColumns: 1,
  shortcuts: {},
  uiScale: 1,
  workspaces: [],
  activeWorkspace: 'essentials',
  autoUpdate: true,
  recentFiles: [],
  lastOpenDir: ''
}

export const IPC = {
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  appVersion: 'app:version',
  /** renderer → main: documentos pasados por la línea de comandos que aún no se han abierto. */
  pendingOpen: 'app:pendingOpen',
  /** main → renderer: se pidió abrir estos documentos (segunda instancia). */
  openPaths: 'app:openPaths',
  fileOpen: 'file:open',
  fileSave: 'file:save',
  fileExport: 'file:export',
  fileExportSet: 'file:exportSet',
  fileOpenMany: 'file:openMany',
  fileThumbnails: 'file:thumbnails',
  paletteImport: 'palette:import',
  paletteExport: 'palette:export',
  confirmClose: 'dialog:confirmClose',
  updatesCheck: 'updates:check',
  autosaveWrite: 'autosave:write',
  autosaveRemove: 'autosave:remove',
  autosaveList: 'autosave:list',
  autosaveRead: 'autosave:read',
  /** main → renderer: el usuario intenta cerrar la ventana. */
  beforeClose: 'app:beforeClose',
  /** renderer → main: ya se puede cerrar (o se canceló). */
  closeDecision: 'app:closeDecision',
  /** main → renderer: pide mostrar un aviso con botones dentro de la aplicación. */
  messageBox: 'app:messageBox',
  /** renderer → main: botón elegido en ese aviso. */
  messageBoxAnswer: 'app:messageBoxAnswer'
} as const

/** Aviso con botones que el proceso principal pide mostrar en la interfaz (no en un diálogo del sistema). */
export interface MessageBoxRequest {
  id: number
  type: 'info' | 'error' | 'question'
  message: string
  detail?: string
  buttons: string[]
  /** Botón marcado (Intro). */
  defaultId: number
  /** Botón que equivale a cerrar el aviso (Esc o clic fuera). */
  cancelId: number
}

export interface OpenedFile {
  path: string
  bytes: Uint8Array
}

export interface RecoveryEntry {
  docId: string
  name: string
  /** Epoch ms de la última modificación. */
  mtime: number
  size: number
}

export type CloseChoice = 'save' | 'discard' | 'cancel'

/** API expuesta en `window.pixeltor` por el preload. */
export interface PixeltorApi {
  platform: string
  getAppVersion(): Promise<string>
  /** Documentos .pixeltor pasados al arrancar (doble clic, asociación de archivos); vacía la cola. */
  takePendingOpen(): Promise<string[]>
  /** Suscripción a «abrir estos documentos» (con la app ya abierta); devuelve la baja. */
  onOpenPaths(handler: (paths: string[]) => void): () => void
  /** Escala de la interfaz (zoom de la ventana, no del lienzo). */
  ui: { setScale(factor: number): void }
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
  }
  files: {
    /** Ruta en disco de un archivo soltado sobre la ventana ('' si no tiene). */
    pathOf(file: File): string
    /** Miniaturas (data URL) de los archivos indicados; null si no existe o no tiene. */
    thumbnails(paths: string[]): Promise<(string | null)[]>
    /** Pide varios archivos (con las extensiones indicadas) y devuelve su contenido. */
    openMany(filterName: string, extensions: string[]): Promise<OpenedFile[]>
    /** Abre el diálogo (o lee `path`) y devuelve el contenido; null si se cancela. */
    open(path?: string): Promise<OpenedFile | null>
    /** Guarda de forma atómica (con .bak). Con `path: null` pide la ruta. Devuelve la ruta final o null. */
    save(req: {
      path: string | null
      suggestedName: string
      bytes: Uint8Array
    }): Promise<string | null>
    /** Exporta un PNG pidiendo la ruta (o usando `path`). */
    /**
     * Pide un nombre (con la extensión `ext`) y escribe cada archivo como «base + sufijo».
     * Devuelve la ruta elegida o null si se cancela. `path` reutiliza una ruta anterior.
     */
    exportSet(req: {
      path: string | null
      suggestedName: string
      ext: string
      filterName: string
      files: { suffix: string; bytes: Uint8Array }[]
    }): Promise<string | null>
    exportPng(req: {
      path: string | null
      suggestedName: string
      bytes: Uint8Array
    }): Promise<string | null>
  }
  palettes: {
    /** Pide un archivo de paleta (.gpl, .pal, .hex, .png); null si se cancela. */
    import(): Promise<OpenedFile | null>
    /** Guarda la paleta en el formato que dé la extensión elegida (se envían todos). Devuelve la ruta o null. */
    export(req: {
      suggestedName: string
      bytes: Record<'gpl' | 'pal' | 'hex' | 'png', Uint8Array>
    }): Promise<string | null>
  }
  updates: {
    /** Búsqueda manual (Ayuda › Buscar actualizaciones…): informa del resultado con un diálogo. */
    check(): Promise<void>
  }
  dialogs: {
    confirmClose(name: string): Promise<CloseChoice>
  }
  autosave: {
    write(docId: string, name: string, bytes: Uint8Array): Promise<void>
    remove(docId: string): Promise<void>
    list(): Promise<RecoveryEntry[]>
    read(docId: string): Promise<Uint8Array | null>
  }
  /** Suscripción al intento de cierre de la ventana; devuelve la función para darse de baja. */
  onBeforeClose(handler: () => void): () => void
  closeDecision(close: boolean): void
  /** Avisos que el proceso principal pide mostrar dentro de la aplicación; devuelve la baja. */
  onMessageBox(handler: (req: MessageBoxRequest) => void): () => void
  /** Responde a un aviso con el índice del botón elegido. */
  answerMessageBox(id: number, response: number): void
}

/** Colores de la barra de título nativa (titleBarOverlay) por tema. */
export const TITLEBAR_OVERLAY: Record<ThemeId, { color: string; symbolColor: string }> = {
  oscuro: { color: '#1F1F1F', symbolColor: '#C8C8C8' },
  gris: { color: '#3A3A3A', symbolColor: '#DADADA' },
  claro: { color: '#E4E4E4', symbolColor: '#3A3A3A' }
}

export const TITLEBAR_HEIGHT = 32

<script setup lang="ts">
// Panel Estilos gráficos (specs/05): apariencias guardadas en el documento. Un clic aplica el
// estilo a la selección; crear, redefinir y eliminar son acciones del registro.
import { computed, nextTick, ref } from 'vue'
import { applyStyle, documentStyles, renameStyle, type GraphicStyle } from '@core/index'
import { actionLabel, execute, isEnabled } from '@/actions/registry'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'
import StyleSwatch from './StyleSwatch.vue'

const docs = useDocumentsStore()
const ui = useUiStore()

const styles = computed<readonly GraphicStyle[]>(() => {
  void docs.rev
  return docs.session ? documentStyles(docs.session) : []
})

const editing = ref('')
const draft = ref('')

function pick(st: GraphicStyle): void {
  ui.activeStyle = st.id
  const s = docs.session
  if (s && s.selectedShapes.length) applyStyle(s, s.selectedShapes, st.id)
}

async function startRename(st: GraphicStyle): Promise<void> {
  editing.value = st.id
  draft.value = st.name
  await nextTick()
  document.querySelector<HTMLInputElement>('[data-testid="style-name-input"]')?.select()
}
function commitRename(): void {
  const id = editing.value
  editing.value = ''
  if (id && docs.session) renameStyle(docs.session, id, draft.value)
}

const BUTTONS = [
  { id: 'style.new', label: 'styles.new' },
  { id: 'style.redefine', label: 'styles.redefine' },
  { id: 'style.delete', label: 'styles.delete' }
] as const
</script>

<template>
  <div class="styles" data-testid="styles-panel">
    <p v-if="!styles.length" class="hint">{{ t('styles.empty') }}</p>
    <ul v-else class="grid" role="listbox" :aria-label="t('styles.label')">
      <li
        v-for="st in styles"
        :key="st.id"
        class="tile"
        :class="{ 'is-active': st.id === ui.activeStyle }"
        role="option"
        :aria-selected="st.id === ui.activeStyle"
        :title="st.name"
        data-testid="style-tile"
        @click="pick(st)"
        @dblclick="startRename(st)"
      >
        <span class="thumb"><StyleSwatch :style="st" /></span>
        <input
          v-if="editing === st.id"
          v-model="draft"
          class="pt-input name"
          data-testid="style-name-input"
          :aria-label="t('styles.rename')"
          maxlength="64"
          @click.stop
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="editing = ''"
          @blur="commitRename"
        />
        <span v-else class="label">{{ st.name }}</span>
      </li>
    </ul>
    <p v-if="styles.length" class="hint">{{ t('styles.hint') }}</p>
    <div class="actions">
      <button
        v-for="b in BUTTONS"
        :key="b.id"
        type="button"
        class="pt-btn pt-btn--secondary"
        :class="{ 'is-dim': !isEnabled(b.id) }"
        :data-action="b.id"
        :title="actionLabel(b.id)"
        @click="execute(b.id)"
      >
        {{ t(b.label) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.styles {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-5);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.tile:hover {
  border-color: var(--text-secondary);
}
.tile.is-active {
  border-color: var(--accent);
}
.thumb {
  display: block;
  aspect-ratio: 1;
  background: repeating-conic-gradient(var(--checker-a) 0 25%, var(--checker-b) 0 50%) 0 0/8px 8px;
}
.label {
  overflow: hidden;
  color: var(--text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name {
  width: 100%;
  min-width: 0;
}
.hint {
  margin: 0;
  color: var(--text-secondary);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.actions :deep(.is-dim) {
  opacity: 0.5;
}
</style>

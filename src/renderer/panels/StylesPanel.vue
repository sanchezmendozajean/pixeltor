<script setup lang="ts">
// Panel Estilos gráficos (specs/05): apariencias guardadas en el documento. Un clic aplica el
// estilo a la selección; crear, redefinir y eliminar son acciones del registro.
import { computed, nextTick, ref } from 'vue'
import { applyStyle, documentStyles, renameStyle, type GraphicStyle } from '@core/index'
import { actionLabel, execute, isEnabled } from '@/actions/registry'
import { useDocumentsStore } from '@/stores/documents'
import { useUiStore } from '@/stores/ui'
import { t } from '@/i18n'
import PtIcon from '@/components/PtIcon.vue'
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
  { id: 'style.new', icon: 'styleNew' },
  { id: 'style.redefine', icon: 'styleRedefine' },
  { id: 'style.delete', icon: 'trash' }
] as const
</script>

<template>
  <div class="styles" data-testid="styles-panel">
    <div class="bar" role="toolbar" :aria-label="t('styles.label')">
      <button
        v-for="b in BUTTONS"
        :key="b.id"
        type="button"
        class="pt-iconbtn pt-iconbtn--28"
        :class="{ 'is-dim': !isEnabled(b.id) }"
        :data-action="b.id"
        :data-tip="actionLabel(b.id)"
        :aria-label="actionLabel(b.id)"
        @click="execute(b.id)"
      >
        <PtIcon :name="b.icon" />
      </button>
      <span class="count">{{ styles.length }}</span>
    </div>
    <p v-if="!styles.length" class="hint">{{ t('styles.empty') }}</p>
    <template v-else>
      <ul class="grid pt-scroll" role="listbox" :aria-label="t('styles.label')">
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
      <p class="hint foot">{{ t('styles.hint') }}</p>
    </template>
  </div>
</template>

<style scoped>
.styles {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}
.bar {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: none;
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
}
.bar .is-dim {
  opacity: 0.4;
}
.count {
  margin-left: auto;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  align-content: start;
  gap: var(--space-3);
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: var(--space-4);
  list-style: none;
  overflow: auto;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  cursor: default;
}
.tile:hover {
  background: var(--bg-hover);
}
.tile.is-active {
  border-color: var(--accent);
  background: var(--accent-muted);
}
.thumb {
  display: block;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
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
  padding: var(--space-5);
  color: var(--text-secondary);
}
.hint.foot {
  flex: none;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border-subtle);
}
</style>

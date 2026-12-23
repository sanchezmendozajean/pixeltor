<script setup lang="ts">
// Equis de la cabecera de un modal: cierra (o cancela) el diálogo. El clic llega al padre.
import PtIcon from './PtIcon.vue'
import { t } from '@/i18n'
</script>

<template>
  <button type="button" class="pt-iconbtn pt-dialog__close" :aria-label="t('dialogs.close')">
    <PtIcon name="close" />
  </button>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import { useLibraryStore } from './modules/library/stores/library.store';
import { useRatingStore } from './modules/rating-system/stores/rating.store';
import { useAppearanceStore } from './modules/customization/stores/appearance.store';
import { requestPersistentStorage } from './app/providers/storagePersistence';

const library = useLibraryStore();
const rating = useRatingStore();
const appearance = useAppearanceStore();

onMounted(() => {
  void library.load();
  void rating.load();
  void appearance.load();
  void requestPersistentStorage();
});
</script>

<template>
  <RouterView />
</template>

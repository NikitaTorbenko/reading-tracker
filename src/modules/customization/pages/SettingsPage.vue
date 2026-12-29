<script setup lang="ts">
import RatingCriteriaEditor from '../../rating-system/components/RatingCriteriaEditor.vue';
import AppearanceEditor from '../components/AppearanceEditor.vue';
import BackupPage from '../../backup/pages/BackupPage.vue';
import { useRatingStore } from '../../rating-system/stores/rating.store';
import { onMounted } from 'vue';

const rating = useRatingStore();
onMounted(() => {
  if (!rating.isInitialized) void rating.load();
});
</script>

<template>
  <div class="page">
    <AppearanceEditor />

    <RatingCriteriaEditor />

    <BackupPage />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { X } from 'lucide-vue-next';
import { useCollectionsStore } from '../stores/collections.store';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';
import type { Book } from '../types/book';

const props = defineProps<{ open: boolean; book: Book | null }>();
const emit = defineEmits<{ close: [] }>();

const collections = useCollectionsStore();
const dialogRef = ref<HTMLElement | null>(null);

useDialogA11y(toRef(props, 'open'), dialogRef, () => emit('close'));

const membership = computed(() => {
  const bookId = props.book?.id;
  if (!bookId) return new Set<string>();
  return new Set(collections.collectionIdsForBook(bookId));
});

async function toggle(collectionId: string, event: Event) {
  if (!props.book) return;
  const input = event.target as HTMLInputElement;
  const checked = input.checked;
  try {
    if (checked) await collections.addBook(collectionId, props.book.id);
    else await collections.removeBook(collectionId, props.book.id);
  } catch {
    // Store exposes collections.error; revert the checkbox to the persisted state.
    input.checked = membership.value.has(collectionId);
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="dialog-backdrop">
      <div
        ref="dialogRef"
        class="dialog dialog-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Коллекции книги"
        tabindex="-1"
      >
        <header class="dialog-header">
          <div>
            <p class="dialog-eyebrow">Библиотека</p>
            <h2 class="dialog-title">Коллекции книги</h2>
            <p v-if="book" class="palette-hint">{{ book.title }}</p>
          </div>
          <button type="button" class="icon-btn" aria-label="Закрыть" @click="emit('close')">
            <X :size="20" aria-hidden="true" />
          </button>
        </header>

        <div class="form">
          <p v-if="collections.collections.length === 0" class="criteria-empty">
            Сначала создайте коллекцию в разделе «Коллекции» на странице библиотеки.
          </p>
          <label
            v-for="collection in collections.collections"
            :key="collection.id"
            class="checkbox-field collection-membership-row"
          >
            <input
              type="checkbox"
              :checked="membership.has(collection.id)"
              @change="toggle(collection.id, $event)"
            />
            <span class="collection-dot" :style="{ background: collection.color || 'var(--color-accent)' }" aria-hidden="true" />
            <span>{{ collection.name }}</span>
          </label>
          <p v-if="collections.error" class="field-error" role="alert">{{ collections.error }}</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-primary" @click="emit('close')">Готово</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

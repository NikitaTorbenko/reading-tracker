<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Layers, Pencil, Plus, Trash2 } from 'lucide-vue-next';
import { useCollectionsStore } from '../stores/collections.store';
import { useLibraryStore } from '../stores/library.store';
import type { Collection } from '../types/collection';

const collections = useCollectionsStore();
const library = useLibraryStore();

const formOpen = ref(false);
const editingId = ref<string | null>(null);
const formError = ref<string | null>(null);
const form = reactive({ name: '', description: '', color: '#a86d4f' });

onMounted(() => {
  if (collections.collections.length === 0 && !collections.isLoading) void collections.load();
});

function openCreate() {
  editingId.value = null;
  form.name = '';
  form.description = '';
  form.color = '#a86d4f';
  formError.value = null;
  formOpen.value = true;
}

function openEdit(collection: Collection) {
  editingId.value = collection.id;
  form.name = collection.name;
  form.description = collection.description ?? '';
  form.color = collection.color ?? '#a86d4f';
  formError.value = null;
  formOpen.value = true;
}

function closeForm() {
  formOpen.value = false;
  editingId.value = null;
  formError.value = null;
}

async function submit() {
  formError.value = null;
  const payload = {
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    color: form.color,
  };
  try {
    if (editingId.value) {
      await collections.update(editingId.value, payload);
    } else {
      await collections.create(payload);
    }
    closeForm();
  } catch (error) {
    formError.value = error instanceof Error ? error.message : 'Не удалось сохранить коллекцию.';
  }
}

async function remove(collection: Collection) {
  const ok = window.confirm(`Удалить коллекцию «${collection.name}»? Книги из библиотеки не удалятся.`);
  if (!ok) return;
  if (library.collectionFilter === collection.id) library.setCollectionFilter('');
  try {
    await collections.remove(collection.id);
  } catch {
    // Store exposes collections.error.
  }
}

function toggleFilter(id: string) {
  library.setCollectionFilter(library.collectionFilter === id ? '' : id);
}
</script>

<template>
  <section class="collections-panel card" aria-label="Пользовательские коллекции">
    <div class="collections-panel-head">
      <div class="collections-panel-title">
        <Layers :size="18" aria-hidden="true" />
        <h2>Коллекции</h2>
        <span class="collections-panel-hint">связи без копий книг</span>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" @click="openCreate">
        <Plus :size="16" aria-hidden="true" /> Новая коллекция
      </button>
    </div>

    <div v-if="collections.collections.length" class="collection-list">
      <div v-for="collection in collections.collections" :key="collection.id" class="collection-item">
        <button
          type="button"
          class="collection-chip"
          :class="{ active: library.collectionFilter === collection.id }"
          :aria-pressed="library.collectionFilter === collection.id"
          @click="toggleFilter(collection.id)"
        >
          <span class="collection-dot" :style="{ background: collection.color || 'var(--color-accent)' }" aria-hidden="true" />
          <span>{{ collection.name }}</span>
          <span class="collection-count">{{ collections.entryCountByCollection[collection.id] ?? 0 }}</span>
        </button>
        <button type="button" class="icon-btn" :aria-label="`Редактировать коллекцию ${collection.name}`" @click="openEdit(collection)">
          <Pencil :size="15" aria-hidden="true" />
        </button>
        <button type="button" class="icon-btn btn-danger" :aria-label="`Удалить коллекцию ${collection.name}`" @click="remove(collection)">
          <Trash2 :size="15" aria-hidden="true" />
        </button>
      </div>
    </div>
    <p v-else class="criteria-empty">Коллекции пока не созданы. Создайте их, чтобы группировать книги по своим признакам.</p>

    <form v-if="formOpen" class="collection-form" @submit.prevent="submit">
      <div class="form-grid">
        <label class="field">
          <span class="field-label">Название *</span>
          <input v-model="form.name" class="input" required maxlength="100" />
        </label>
        <label class="field">
          <span class="field-label">Описание</span>
          <input v-model="form.description" class="input" maxlength="500" />
        </label>
        <label class="field">
          <span class="field-label">Цвет метки</span>
          <input v-model="form.color" class="input color-input" type="color" />
        </label>
      </div>
      <p v-if="formError || collections.error" class="field-error" role="alert">
        {{ formError || collections.error }}
      </p>
      <div class="dialog-actions">
        <button type="button" class="btn btn-secondary" @click="closeForm">Отмена</button>
        <button type="submit" class="btn btn-primary">{{ editingId ? 'Сохранить' : 'Создать' }}</button>
      </div>
    </form>
    <p v-else-if="collections.error" class="field-error" role="alert">{{ collections.error }}</p>
  </section>
</template>

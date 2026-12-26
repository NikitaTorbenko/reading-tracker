<script setup lang="ts">
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  House,
  Layers,
  LibraryBig,
  NotebookPen,
  Settings,
  Sofa,
  Sparkles,
} from 'lucide-vue-next';
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { useNetworkStatus } from '../../shared/composables/useNetworkStatus';

const route = useRoute();
const { status: networkStatus } = useNetworkStatus();

const navItems = [
  { to: '/', label: 'Главная', icon: House, name: 'home' },
  { to: '/library', label: 'Библиотека', icon: LibraryBig, name: 'library' },
  { to: '/rooms', label: 'Комнаты', icon: Sofa, name: 'rooms' },
  { to: '/calendar', label: 'Календарь', icon: CalendarDays, name: 'calendar' },
  { to: '/journal', label: 'Дневник', icon: NotebookPen, name: 'journal' },
  { to: '/statistics', label: 'Статистика', icon: ChartColumn, name: 'statistics' },
  { to: '/tier-lists', label: 'Тир-листы', icon: Layers, name: 'tier-lists' },
  { to: '/discovery', label: 'Нейропоиск', icon: Sparkles, name: 'discovery' },
  { to: '/settings', label: 'Настройки', icon: Settings, name: 'settings' },
] as const;

const currentTitle = computed(() => {
  const title = route.meta.title;
  return typeof title === 'string' ? title : 'Reading Tracker';
});

function isActive(name: string): boolean {
  if (route.name === name) return true;
  return name === 'library' && route.name === 'book-details';
}
</script>

<template>
  <div class="app-shell">
    <a class="skip-link" href="#main-content">Перейти к содержимому</a>

    <aside class="sidebar">
      <div class="brand" aria-label="Reading Tracker">
        <div class="brand-mark" aria-hidden="true">
          <BookOpen :size="22" />
        </div>
        <div class="brand-text">
          <span class="brand-name">Reading Tracker</span>
          <span class="brand-tagline">личная библиотека</span>
        </div>
      </div>

      <nav class="nav" aria-label="Боковая навигация">
        <RouterLink
          v-for="item in navItems"
          :key="item.name"
          :to="item.to"
          class="nav-link"
          :class="{ active: isActive(item.name) }"
          :aria-current="isActive(item.name) ? 'page' : undefined"
        >
          <component :is="item.icon" :size="20" class="nav-icon" aria-hidden="true" />
          <span class="nav-label">{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-note">
        <p class="sidebar-note-title">Локальный режим</p>
        <p class="sidebar-note-text">
          Данные сохраняются на этом устройстве. Интернет не нужен для работы с библиотекой.
        </p>
      </div>
    </aside>

    <div class="main-wrap">
      <header class="topbar">
        <div>
          <p class="topbar-eyebrow">Reading Tracker</p>
          <h1 class="topbar-title">{{ currentTitle }}</h1>
        </div>
        <span
          v-if="networkStatus !== 'online'"
          class="network-pill"
          role="status"
          title="Локальные данные доступны; внешний поиск и скачивание обложек требуют интернета"
        >
          {{ networkStatus === 'offline' ? 'Офлайн' : 'Внешние сервисы недоступны' }} · локальные данные доступны
        </span>
      </header>

      <main id="main-content" class="content" tabindex="-1">
        <RouterView />
      </main>
    </div>

    <nav class="mobile-nav" aria-label="Основная навигация">
      <RouterLink
        v-for="item in navItems"
        :key="item.name"
        :to="item.to"
        class="mobile-nav-link"
        :class="{ active: isActive(item.name) }"
        :aria-label="item.label"
        :aria-current="isActive(item.name) ? 'page' : undefined"
      >
        <component :is="item.icon" :size="20" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>

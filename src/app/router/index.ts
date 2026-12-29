import { createRouter, createWebHistory } from 'vue-router';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      component: () => import('../layouts/AppLayout.vue'),
      children: [
        {
          path: '',
          name: 'home',
          component: () => import('../../modules/library/pages/HomePage.vue'),
          meta: { title: 'Главная' },
        },
        {
          path: 'library',
          name: 'library',
          component: () => import('../../modules/library/pages/LibraryPage.vue'),
          meta: { title: 'Библиотека' },
        },
        {
          path: 'library/:id',
          name: 'book-details',
          component: () => import('../../modules/library/pages/BookDetailsPage.vue'),
          meta: { title: 'Книга' },
        },
        {
          path: 'rooms',
          name: 'rooms',
          component: () => import('../../modules/bookshelf/pages/RoomsPage.vue'),
          meta: { title: 'Комнаты' },
        },
        {
          path: 'calendar',
          name: 'calendar',
          component: () => import('../../modules/calendar/pages/CalendarPage.vue'),
          meta: { title: 'Календарь' },
        },
        {
          path: 'journal',
          name: 'journal',
          component: () => import('../../modules/reading-journal/pages/JournalPage.vue'),
          meta: { title: 'Дневник' },
        },
        {
          path: 'statistics',
          name: 'statistics',
          component: () => import('../../modules/statistics/pages/StatisticsPage.vue'),
          meta: { title: 'Статистика' },
        },
        {
          path: 'tier-lists',
          name: 'tier-lists',
          component: () => import('../../modules/tier-list/pages/TierListPage.vue'),
          meta: { title: 'Тир-листы' },
        },
        {
          path: 'discovery',
          name: 'discovery',
          component: () => import('../../modules/discovery/pages/DiscoveryPage.vue'),
          meta: { title: 'Нейропоиск' },
        },
        {
          path: 'settings',
          name: 'settings',
          component: () => import('../../modules/customization/pages/SettingsPage.vue'),
          meta: { title: 'Настройки' },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior() {
    return { top: 0 };
  },
});

router.afterEach((to) => {
  const title = to.meta.title;
  document.title =
    typeof title === 'string' ? `${title} · Reading Tracker` : 'Reading Tracker';
});

export default router;

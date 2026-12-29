import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import router from './app/router';
import './styles/main.scss';

const app = createApp(App);

app.use(createPinia());
app.use(router);

app.mount('#app');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('[pwa] service worker registration failed', error);
    });
  });
}

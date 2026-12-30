<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Camera, X } from 'lucide-vue-next';
import { isValidIsbn, normalizeIsbn } from '../../book-search/utils/isbn';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; detected: [isbn: string] }>();

const videoRef = ref<HTMLVideoElement | null>(null);
const devices = ref<MediaDeviceInfo[]>([]);
const selectedDeviceId = ref('');
const error = ref<string | null>(null);
const scanning = ref(false);
const dialogRef = ref<HTMLElement | null>(null);
let controls: IScannerControls | null = null;
let startToken = 0;

useDialogA11y(toRef(props, 'open'), dialogRef, close);

function stop() {
  startToken += 1;
  controls?.stop();
  controls = null;
  scanning.value = false;
}

async function start() {
  stop();
  const token = startToken;
  error.value = null;
  if (!navigator.mediaDevices?.getUserMedia) {
    error.value = 'Камера недоступна в этом браузере или без защищённого соединения (HTTPS).';
    return;
  }
  if (!videoRef.value) return;
  scanning.value = true;
  try {
    const reader = new BrowserMultiFormatReader();
    const nextControls = await reader.decodeFromVideoDevice(
      selectedDeviceId.value || undefined,
      videoRef.value,
      (result) => {
        if (token !== startToken) return;
        if (!result) return;
        const raw = result.getText();
        const text = normalizeIsbn(raw);
        if (!isValidIsbn(text)) {
          stop();
          error.value = `Распознан штрихкод «${raw}», но это не ISBN-10/13. Поиск по ISBN невозможен — введите данные вручную или попробуйте другой штрихкод.`;
          return;
        }
        stop();
        emit('detected', text);
        emit('close');
      },
    );
    if (token !== startToken) {
      // Dialog closed or camera changed while the stream was starting: release it immediately.
      nextControls.stop();
      return;
    }
    controls = nextControls;
    devices.value = await BrowserMultiFormatReader.listVideoInputDevices();
  } catch (err) {
    if (token !== startToken) return;
    scanning.value = false;
    error.value =
      err instanceof Error
        ? `Не удалось открыть камеру: ${err.message}`
        : 'Не удалось открыть камеру. Проверьте разрешения браузера.';
  }
}

function close() {
  stop();
  emit('close');
}

watch(
  () => props.open,
  (open) => {
    if (open) void start();
    else stop();
  },
  // 'post' ensures the teleported <video> element exists before getUserMedia starts.
  { flush: 'post' },
);

onMounted(() => {
  if (props.open) void start();
});
onBeforeUnmount(stop);
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="dialog-backdrop">
      <div
        ref="dialogRef"
        class="dialog dialog-sm scanner-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Сканирование ISBN"
        tabindex="-1"
      >
        <header class="dialog-header">
          <div>
            <p class="dialog-eyebrow">Библиотека</p>
            <h2 class="dialog-title">Сканировать ISBN</h2>
          </div>
          <button type="button" class="icon-btn" aria-label="Закрыть" @click="close">
            <X :size="20" />
          </button>
        </header>

        <div class="scanner-body">
          <div class="scanner-video-wrap">
            <video ref="videoRef" class="scanner-video" muted playsinline></video>
            <div v-if="!scanning && !error" class="scanner-overlay">
              <Camera :size="28" />
              <span>Запуск камеры…</span>
            </div>
          </div>

          <p v-if="error" class="error-banner" role="alert">{{ error }}</p>
          <p v-else class="palette-hint">Наведите камеру на штрихкод на обороте книги.</p>
          <button v-if="error" type="button" class="btn btn-secondary" @click="start">
            Сканировать снова
          </button>

          <label v-if="devices.length > 1" class="field">
            <span class="field-label">Камера</span>
            <select v-model="selectedDeviceId" class="input" @change="start">
              <option value="">Камера по умолчанию</option>
              <option v-for="device in devices" :key="device.deviceId" :value="device.deviceId">
                {{ device.label || 'Камера' }}
              </option>
            </select>
          </label>
        </div>
      </div>
    </div>
  </Teleport>
</template>

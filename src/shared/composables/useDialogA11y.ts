import { onBeforeUnmount, watch, type Ref } from 'vue';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface DialogHandle {
  container: Ref<HTMLElement | null>;
  onClose: () => void;
  restoreFocus: () => void;
}

/** Nested dialogs share one stack so Escape and Tab always target the topmost one. */
const dialogStack: DialogHandle[] = [];
let listenerAttached = false;

function visibleFocusable(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => element.offsetParent !== null || element === document.activeElement,
  );
}

function handleKeyDown(event: KeyboardEvent) {
  const active = dialogStack[dialogStack.length - 1];
  if (!active) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    active.onClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const container = active.container.value;
  if (!container) return;
  const items = visibleFocusable(container);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
}

function attach() {
  if (listenerAttached || typeof document === 'undefined') return;
  document.addEventListener('keydown', handleKeyDown);
  listenerAttached = true;
}

function detach() {
  if (!listenerAttached || typeof document === 'undefined') return;
  document.removeEventListener('keydown', handleKeyDown);
  listenerAttached = false;
}

/**
 * Adds Escape-to-close, Tab focus trapping and focus restoration to a modal dialog.
 * Backdrop clicks are intentionally NOT handled here: forms require explicit cancel.
 */
export function useDialogA11y(
  open: Ref<boolean>,
  container: Ref<HTMLElement | null>,
  onClose: () => void,
) {
  let previousFocus: HTMLElement | null = null;
  let handle: DialogHandle | null = null;
  let wasOpen = false;

  function enter() {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    handle = {
      container,
      onClose,
      restoreFocus: () => previousFocus?.focus(),
    };
    dialogStack.push(handle);
    attach();
    const items = container.value ? visibleFocusable(container.value) : [];
    (items[0] ?? container.value)?.focus();
  }

  function leave() {
    if (handle) {
      const index = dialogStack.indexOf(handle);
      if (index !== -1) dialogStack.splice(index, 1);
      handle.restoreFocus();
      handle = null;
    }
    previousFocus = null;
    if (dialogStack.length === 0) detach();
  }

  watch(
    open,
    (isOpen) => {
      if (isOpen === wasOpen) return;
      wasOpen = isOpen;
      if (isOpen) enter();
      else leave();
    },
    { flush: 'post' },
  );

  if (open.value) {
    wasOpen = true;
    // watch is not immediate, so handle the initial-open case after mount.
    queueMicrotask(() => {
      if (open.value && !handle) enter();
    });
  }

  onBeforeUnmount(() => {
    if (handle) leave();
  });
}

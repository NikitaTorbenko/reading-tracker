export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // Fallback for environments without randomUUID.
  const random = Math.random().toString(16).slice(2);
  const time = Date.now().toString(16);
  return `id-${time}-${random}`;
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  if (
    date.getFullYear() !== Number(y) ||
    date.getMonth() !== Number(m) - 1 ||
    date.getDate() !== Number(d)
  ) {
    return null;
  }
  return date;
}

export function shiftDateKey(key: string, days: number): string {
  const date = parseDateKey(key) ?? new Date();
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

/** Shifts months/years while clamping the day to the target month length. */
export function shiftCalendarKey(key: string, months: number): string {
  const date = parseDateKey(key) ?? new Date();
  const desiredDay = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(desiredDay, daysInMonth));
  return toDateKey(date);
}

export function eachDateKey(from: string, to: string): string[] {
  const result: string[] = [];
  let current = from;
  let guard = 0;
  while (current <= to && guard < 3660) {
    result.push(current);
    current = shiftDateKey(current, 1);
    guard += 1;
  }
  return result;
}

export function monthGridKeys(year: number, month: number): string[] {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday first
  const start = new Date(year, month, 1 - startOffset);
  const keys: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    keys.push(toDateKey(d));
  }
  return keys;
}

export function startOfWeekKey(key: string): string {
  const date = parseDateKey(key) ?? new Date();
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return toDateKey(date);
}

export function formatRuDate(key: string): string {
  const date = parseDateKey(key);
  if (!date) return key;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatRuMonth(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
  });
}

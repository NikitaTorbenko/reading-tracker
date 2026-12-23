export function normalizeIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function isValidIsbn(raw: string): boolean {
  const value = normalizeIsbn(raw);
  if (value.length === 13 && /^\d{13}$/.test(value)) {
    const sum = value
      .slice(0, 12)
      .split('')
      .reduce((acc, digit, i) => acc + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
    return (10 - (sum % 10)) % 10 === Number(value[12]);
  }
  if (value.length === 10 && /^\d{9}[\dX]$/.test(value)) {
    const sum = value
      .slice(0, 9)
      .split('')
      .reduce((acc, digit, i) => acc + Number(digit) * (10 - i), 0);
    const check = (11 - (sum % 11)) % 11;
    return check === (value[9] === 'X' ? 10 : Number(value[9]));
  }
  return false;
}

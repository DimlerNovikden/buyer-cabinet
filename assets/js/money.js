const NBSP = '\u00A0';

/** Форматирует копейки в рубли: 13178600 → «131 786 ₽», 90550 → «905,50 ₽». */
export function formatRub(kopecks) {
  if (kopecks === null || kopecks === undefined) return '—';
  const sign = kopecks < 0 ? '−' : '';
  const abs = Math.abs(Math.trunc(kopecks));
  const rubles = Math.floor(abs / 100);
  const cents = abs % 100;
  const grouped = String(rubles).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  if (cents === 0) return `${sign}${grouped}${NBSP}₽`;
  return `${sign}${grouped},${String(cents).padStart(2, '0')}${NBSP}₽`;
}

/** 8, 'шт.' → «8 шт.» (с неразрывным пробелом). */
export function formatQuantity(quantity, unit) {
  return `${quantity}${NBSP}${unit}`;
}

/** Приклеивает единицы измерения к числу: «3 м» → «3 м» с неразрывным пробелом, чтобы не рвалось при переносе. */
export function bindUnits(text) {
  if (!text) return text;
  return text.replace(/(\d)\s+(м|мм|°|шт\.)/g, '$1\u00A0$2');
}

/** «2-3 рабочих дня» → «2–3 рабочих дня»: типографское тире в числовых диапазонах. */
export function formatEta(eta) {
  if (!eta) return null;
  return eta.replace(/(\d)\s*-\s*(\d)/g, '$1–$2');
}

/** Русская форма множественного числа: plural(1, 'позиция', 'позиции', 'позиций'). */
export function plural(count, one, few, many) {
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

export function positionWord(count) {
  return plural(count, 'позиция', 'позиции', 'позиций');
}

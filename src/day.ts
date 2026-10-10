export const DEFAULT_LABEL = 'Frühschicht';

export function viennaToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Vienna' });
}

export function viennaClock() {
  return new Date().toLocaleTimeString('de-AT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Vienna',
  });
}

export function asDay(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : viennaToday();
}

export function asLabel(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_LABEL;
}

/**
 * Формирует экранированный фрагмент регулярного выражения для текста.
 * @param text — Текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, 'i');
}

/** Общие данные списка "Configurations" техника A: адреса, API и таймауты загрузки. */
export const CONFIGURATION_ROW_CONTENT = {
  buildExactPattern,
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
  },
  pageTitle: /^Configurations - /,
  loadTimeoutMs: 60_000,
};

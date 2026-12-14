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

/** Общие данные страницы конфигурации техника A: панели, хлебные крошки, адреса. */
export const CONFIGURATION_MAIN_INFO = {
  buildExactPattern,
  panelTitles: {
    configurationInfo: /^\s*configuration\s+info\s*$/i,
  },
  selectors: {
    panel: 'app-panel',
    panelHeader: 'app-panel-header',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    configurations: '/api/ecuMapConfigs',
  },
  /** Адрес страницы конфигурации после клика по имени. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
};

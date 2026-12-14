const CASE_ID = 'AA-900644-001';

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

/**
 * Формирует путь API списка профилей вкладки "ECU PROFILES" конфигурации.
 * @param configId — Идентификатор конфигурации из адреса страницы.
 * @returns Путь "/api/ecuMapConfigs/<id>/ecuProfiles".
 */
function buildEcuProfilesApi(configId: string): string {
  return `/api/ecuMapConfigs/${configId}/ecuProfiles`;
}

/** Данные кейса AA-900644-001: счётчик вкладки "ECU PROFILES (N)" равен числу профилей техника на конфигурации. */
export const CONFIGURATION_ECU_PROFILES_COUNTER = {
  caseId: CASE_ID,
  title: 'Счётчик ECU Profiles показывает количество профилей, использующих конфигурацию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Test Data называет 7 профилей техника на "Ford 2011-2012 6.7L PK/CC - Engine_081423", но на общем ' +
          'стенде её используют и копии других прогонов (2026-12-04 — 42). Число профилей техника берётся со ' +
          'стенда в момент проверки: полный список вкладки "ECU PROFILES".',
      },
    ],
  },
  buildExactPattern,
  buildEcuProfilesApi,
  /** Default-конфигурация кейса (стартовая страница). */
  configurationName: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    configurations: '/api/ecuMapConfigs',
  },
  /** Адрес вкладки "ECU PROFILES"; группа 1 — идентификатор конфигурации. */
  ecuProfilesUrl: /\/wp\/ecuMapConfigs\/(\d+)\/ecu-profiles/,
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  tabs: {
    ecuProfiles: /^\s*ecu\s+profiles(\s*\(\d+\))?\s*$/i,
    /** Число профилей в названии вкладки "ECU PROFILES (N)". */
    counter: /\((\d+)\)/,
  },
  selectors: {
    tab: 'a.tab',
    row: 'app-table-body-row',
    configName: '.name-cell-title',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  /** Сколько раз снять пару "счётчик — список", если параллельный прогон изменил профили между чтениями. */
  snapshotAttempts: 3,
  /** Загрузка порции списка. */
  loadTimeoutMs: 60_000,
  /** Таймаут теста: вход, прокрутка списка конфигураций и полного списка профилей. */
  testTimeoutMs: 300_000,
  steps: {
    count:
      '1.1 Число в названии вкладки "ECU PROFILES (N)" равно количеству профилей активного техника, ' +
      'использующих выбранную конфигурацию',
  },
  expected:
    '1.1 Число в названии вкладки "ECU PROFILES (N)" равно количеству профилей активного техника, ' +
    'использующих выбранную конфигурацию.',
};

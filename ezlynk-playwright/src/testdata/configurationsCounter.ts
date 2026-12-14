const CASE_ID = 'AA-900623-001';

/**
 * Формирует регулярное выражение точного текста заголовка "N Configurations".
 * @param count — Ожидаемое число конфигураций.
 * @returns Регулярное выражение заголовка.
 */
function buildHeaderPattern(count: number): RegExp {
  return new RegExp(`^\\s*${count}\\s+Configurations?\\s*$`, 'i');
}

/** Данные кейса AA-900623-001: счётчик в заголовке страницы "Configurations" техника A. */
export const CONFIGURATIONS_COUNTER = {
  caseId: CASE_ID,
  title: 'Счётчик "N Configurations" равен количеству строк конфигураций в таблице',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  buildHeaderPattern,
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
  },
  pageTitle: /^Configurations - /,
  /** Default-конфигурации из Test Data, которые должны попасть в подсчёт строк. */
  defaultConfigurations: [
    'Ford 2018-2019 3.0L Pickup - Transmission_032323',
    'Ram 2013-2018 6.7L Pickup 68RFE - Transmission_032224',
  ],
  /** Размер порции списка при прокрутке (take). */
  pageSize: 15,
  /** Сколько раз повторить подсчёт, если параллельный прогон изменил число конфигураций во время прокрутки. */
  countAttempts: 3,
  loadTimeoutMs: 60_000,
  testTimeoutMs: 240_000,
  expected:
    '1.1 Число в заголовке "N Configurations" равно количеству строк конфигураций, записанному перед шагом 1.',
};

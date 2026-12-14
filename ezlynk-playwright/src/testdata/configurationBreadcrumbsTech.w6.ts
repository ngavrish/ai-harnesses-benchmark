import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900634-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900634 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900634 Custom ECM r${attempt}`);
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-900634-001: хлебные крошки страницы конфигурации техника и возврат к "Configurations". */
export const CONFIGURATION_BREADCRUMBS_TECH = {
  caseId: CASE_ID,
  title: 'Хлебные крошки конфигурации возвращают на предыдущую страницу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          'с меткой прогона ("Add configuration"); Cleanup удаляет её.',
      },
    ],
  },
  buildCustomConfigName,
  buildExactPattern,
  /** Подпись первой крошки (ссылки на список). */
  rootCrumb: 'Configurations',
  selectors: {
    crumbs: 'app-breadcrumbs .breadcrumb-item',
    rootCrumb: 'app-breadcrumbs a[test-id="breadcrumb_item_1"]',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует путь страницы конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки "MAIN INFO" конфигурации.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
  },
  /** Запросы, которые отправляет само приложение (только для ожидания ответов). */
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
  },
  /** Визард "Add configuration": своя Custom ECM-конфигурация для Cal ID кейса. */
  configWizard: {
    calId: 'F_SUPERDUTY_1112_67LCA',
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
    buttons: { create: 'Create', delete: 'Delete' },
  },
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании и удалении конфигурации бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Ожидание порции списка "Configurations". */
  loadTimeoutMs: 60_000,
  /** Адрес страницы конфигурации после клика по имени. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  /** Адрес списка "Configurations" (без идентификатора конфигурации). */
  configurationsUrl: /\/wp\/ecuMapConfigs(\?.*)?$/,
  pageTitle: /^Configurations - /,
  steps: {
    crumbCount: '1.1 Хлебные крошки состоят из двух элементов',
    rootCrumb: '1.1 Первая крошка — ссылка "Configurations"',
    lastCrumb: '1.1 Хлебные крошки имеют вид "Configurations" > имя открытой конфигурации',
    listUrl: '2.1 Открыт адрес списка "Configurations"',
    listTitle: '2.1 Заголовок страницы — "Configurations"',
  },
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  expected: '2.1 Открывается предыдущая страница "Configurations".',
};

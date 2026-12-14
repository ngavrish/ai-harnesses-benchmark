import { createRunName } from './runData.js';

const CASE_ID = 'AA-900634-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900634 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900634 Custom ECM r${attempt}`);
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
  /** Подпись первой крошки (ссылки на список). */
  rootCrumb: 'Configurations',
  selectors: {
    crumbs: 'app-breadcrumbs .breadcrumb-item',
    rootCrumb: 'app-breadcrumbs a[test-id="breadcrumb_item_1"]',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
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

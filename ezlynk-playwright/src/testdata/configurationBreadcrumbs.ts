const CASE_ID = 'AA-901183-001';
const CONFIGURATION_NAME = 'Ford 2011-2012 6.7L PK/CC - Engine_081423';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Данные кейса AA-901183-001: хлебные крошки страницы конфигурации администратора. */
export const CONFIGURATION_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки страницы конфигурации отображаются и ведут на список конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Конфигурация по умолчанию, привязанная к Cal ID F_SUPERDUTY_1112_67LCA; тест её только читает. */
  configurationName: CONFIGURATION_NAME,
  configurationNamePattern: createExactTextPattern(CONFIGURATION_NAME),
  rootCrumb: 'Configurations',
  configurationsTab: /^\s*CONFIGURATIONS\s*$/i,
  nameColumn: /^\s*Configuration Name\s*$/,
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    configurationsList: /\/wp\/administration\/ecuProfile\/configurations(\?[^/]*)?$/,
    configuration: /\/wp\/administration\/ecuProfile\/configurations\/item\/\d+$/,
  },
  api: {
    list: '/api/admin/ECUProfile/Configuration/list',
  },
  loadTimeoutMs: 90000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    chain: `1.1 Отображается цепочка "Configurations › ${CONFIGURATION_NAME}".`,
    configurationsTab: '2.1 Открывается вкладка "CONFIGURATIONS" со списком конфигураций.',
  },
};

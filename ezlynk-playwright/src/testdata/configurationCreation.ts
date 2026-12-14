const CASE_ID = 'AA-900631-001';

/** Данные кейса AA-900631-001: кнопка "Add configuration" открывает визард создания конфигурации. */
export const CONFIGURATION_CREATION = {
  caseId: CASE_ID,
  title: 'Кнопка "Add configuration" открывает создание конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
  },
  pageTitle: /^Configurations - /,
  wizardTitle: '1. SELECT TYPE AND MODULE',
  blocks: {
    type: {
      title: 'SELECT CONFIGURATION TYPE',
      options: {
        'type-extended': 'EXTENDED DEFAULT CONFIGURATION',
        'type-custom': 'CUSTOM CONFIGURATION',
      },
    },
    module: {
      title: 'SELECT CONFIGURATION MODULE',
      options: {
        'module-ecm': 'ECM',
        'module-tcm': 'TCM',
      },
    },
  },
  footerButtons: {
    _back: 'Cancel',
    _next: 'Next',
  },
  /** Задержка app-button, в течение которой повторный клик теряется. */
  buttonClickDelayMs: 300,
  loadTimeoutMs: 60000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened:
      '1.1 Открывается окно "1. SELECT TYPE AND MODULE" с вариантами "EXTENDED DEFAULT CONFIGURATION" и "CUSTOM CONFIGURATION" в блоке "SELECT CONFIGURATION TYPE", вариантами "ECM" и "TCM" в блоке "SELECT CONFIGURATION MODULE" и кнопками "Cancel" и "Next".',
  },
};

import { createRunName } from './runData.js';

const CASE_ID = 'AA-900637-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900637 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900637 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900637-001: меню 3dot на странице конфигурации только у custom и extended. */
export const CONFIGURATION_PAGE_MENU = {
  caseId: CASE_ID,
  title: 'Меню на странице конфигурации доступно только для custom и extended',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона; Cleanup удаляет её. Общие ' +
          'конфигурации только открываются, пункты меню не нажимаются.',
      },
    ],
  },
  buildCustomConfigName,
  extendedName: 'AAT-REAL Extended ECM',
  defaultName: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  selectors: {
    /** Меню 3dot конфигурации (на странице — в блоках "Configuration info" и "Linked Cal IDs"). */
    menu: 'app-ecu-map-config-context-menu',
    /** Кнопка с иконкой 3dot. */
    menuButton: 'app-ecu-map-config-context-menu .dropdown-icon',
    /** Раскрытый список меню 3dot. */
    menuDropdown: 'app-ecu-map-config-context-menu .dropdown-container',
    /** Пункт раскрытого меню. */
    menuItem: 'app-context-menu-item .title',
  },
  /** Адрес страницы конфигурации (открывается вкладка "MAIN INFO"). */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  /** Таймаут теста: создание конфигурации визардом, три страницы конфигураций и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    customMenu: '1.1 На странице custom-конфигурации открывается меню 3dot',
    extendedPage: '2.1 Открывается страница extended-конфигурации',
    extendedMenu: '3.1 На странице extended-конфигурации открывается меню 3dot',
  },
  expected: '4.1 На странице default-конфигурации меню 3dot недоступно.',
};

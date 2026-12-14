import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900637-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900637 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900637 Custom ECM r${attempt}`);
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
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
  buildExactPattern,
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
  pageTitle: /^Configurations - /,
  panelTitles: {
    configurationInfo: /^\s*configuration\s+info\s*$/i,
  },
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
    panel: 'app-panel',
    panelHeader: 'app-panel-header',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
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

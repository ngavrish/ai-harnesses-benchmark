import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900638-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900638 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900638 Custom ECM r${attempt}`);
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-900638-001: "Link Cal IDs" открывает визард связи конфигурации с Cal ID. */
export const CONFIGURATION_LINK_CAL_IDS_WIZARD = {
  caseId: CASE_ID,
  title: '"Link Cal IDs" открывает визард связи конфигурации с Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона; Cleanup закрывает визард кнопкой ' +
          '"Cancel" и удаляет конфигурацию по id через UI. Действие "Link Cal IDs" на стенде — пункт ' +
          'меню 3dot блока "LINKED CAL IDS".',
      },
    ],
  },
  buildCustomConfigName,
  buildExactPattern,
  /** Пункт меню 3dot блока "LINKED CAL IDS". */
  linkOption: /^\s*Link Cal IDs\s*$/i,
  /** Заголовок первого шага визарда связи. */
  firstStepTitle: /^\s*1\.\s*Link Cal IDs\s*$/i,
  cancelButton: /^\s*Cancel\s*$/i,
  selectors: {
    /** Кнопка 3dot блока. */
    menuButton: 'app-context-menu .dropdown-icon',
    /** Пункт раскрытого меню 3dot. */
    menuItem: '.dropdown-container app-context-menu-item .title',
    /** Визард связи конфигурации с Cal ID. */
    wizard: 'app-link-calid-modal',
    /** Шаг визарда. */
    wizardStep: 'app-link-calid-modal app-modal-wizard-step',
    /** Заголовок шага визарда. */
    wizardStepTitle: 'app-modal-header .title',
    /** Строки списка Cal ID шага "Link Cal IDs". */
    wizardCalIdRow: 'app-link-cal-ids li',
    /** Кнопки нижней панели визарда. */
    wizardFooterButton: 'app-modal-footer app-button',
    tab: 'a.tab',
    panel: 'app-panel',
    panelHeader: 'app-panel-header',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  panelTitles: {
    linkedCalIds: /^\s*linked\s+cal\s+ids\s*$/i,
  },
  routes: {
    customers: '/wp/customers',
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
  /** Визард "Add configuration": своя Custom ECM-конфигурация кейса. */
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
  /** Адрес вкладки "MAIN INFO" страницы конфигурации. */
  mainInfoUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  mainInfoTab: /^\s*main\s+info\s*$/i,
  pageTitle: /^Configurations - /,
  /** Ожидание запроса списка клиентов после входа; дольше — портал завис на загрузке. */
  portalBootTimeoutMs: 25_000,
  /** Таймаут теста: создание конфигурации визардом, страница конфигурации и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    wizardCalIds: '1.1 В визарде связи конфигурации с Cal ID отображается список Cal ID',
  },
  expected: '1.1 Открывается визард связи конфигурации с Cal ID.',
};

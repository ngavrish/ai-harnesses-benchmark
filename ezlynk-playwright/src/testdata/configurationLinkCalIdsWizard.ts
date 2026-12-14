import { createRunName } from './runData.js';

const CASE_ID = 'AA-900638-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900638 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900638 Custom ECM r${attempt}`);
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
          '"Cancel" и удаляет конфигурацию. Действие "Link Cal IDs" на стенде — пункт меню 3dot блока ' +
          '"LINKED CAL IDS".',
      },
    ],
  },
  buildCustomConfigName,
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
  },
  routes: {
    customers: '/wp/customers',
  },
  api: {
    customers: '/api/Customer/list',
  },
  /** Ожидание запроса списка клиентов после входа; дольше — портал завис на загрузке. */
  portalBootTimeoutMs: 25_000,
  /** Таймаут теста: создание конфигурации визардом, страница конфигурации и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    wizardCalIds: '1.1 В визарде связи конфигурации с Cal ID отображается список Cal ID',
  },
  expected: '1.1 Открывается визард связи конфигурации с Cal ID.',
};

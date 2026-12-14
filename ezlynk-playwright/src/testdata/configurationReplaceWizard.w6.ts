import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900650-001';

/** Тип конфигурации, которую заменяет визард. */
export type ReplaceConfigType = 'custom' | 'extended';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900650 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900650 Custom ECM r${attempt}`);
}

/**
 * Формирует текст пункта 2.1/7.1 для ветки, выбранной по признаку "Don't show this again".
 * @param item — Номер пункта: 2.1 (custom) или 7.1 (extended).
 * @param type — Тип конфигурации.
 * @param disclaimerAccepted — Отмечалась ли ранее опция "Don't show this again".
 * @returns Текст шага проверки.
 */
function buildReplaceOpenStep(
  item: '2.1' | '7.1',
  type: ReplaceConfigType,
  disclaimerAccepted: boolean,
): string {
  return disclaimerAccepted
    ? `${item} "Don't show this again" отмечалась ранее: сразу открывается визард замены ` +
        `${type}-конфигурации на шаге "1. SELECT TYPE"`
    : `${item} "Don't show this again" ранее не отмечалась: открывается окно "EFFECT OF REPLACEMENT"`;
}

/** Данные кейса AA-900650-001: "Replace" открывает "EFFECT OF REPLACEMENT" или визард замены. */
export const CONFIGURATION_REPLACE_WIZARD = {
  caseId: CASE_ID,
  title:
    '"Replace" открывает окно "EFFECT OF REPLACEMENT" или визард замены custom- и ' +
    'extended-конфигураций на шаге "1. SELECT TYPE"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона; Cleanup удаляет её. ' +
          'Признак "Don\'t show this again" читается из operation/info и не меняется (флажок не ' +
          'отмечается); визарды закрываются без сохранения.',
      },
    ],
  },
  buildCustomConfigName,
  buildReplaceOpenStep,
  extendedName: 'AAT-REAL Extended ECM',
  replaceOption: 'Replace',
  effectTitle: 'Effect of replacement',
  okButton: 'OK',
  selectTypeTitle: '1. Select type',
  customTypeBadge: 'Custom',
  api: {
    /** Сведения о пользователе и компании, в том числе признак "Don't show this again". */
    info: '/api/web-application/operation/info',
  },
  selectors: {
    /** Пункт раскрытого меню 3dot. */
    menuItem: 'app-context-menu-item',
    /** Название пункта меню. */
    menuItemTitle: '.title',
    /** Содержимое модального окна. */
    modal: '.modal-adaptive-content-holder',
    /** Заголовок модального окна. */
    modalTitle: 'app-modal-title .title',
    /** Кнопка окна. */
    button: 'app-button',
    /** Кнопка закрытия (крестик) окна. */
    closeButton: 'app-modal-close-button',
    /** Шаг "1. Select type" визарда замены конфигурации. */
    selectTypeStep: 'app-replace-ecu-map-config-modal app-modal-wizard-step.type-module-step',
    /** Кнопка "Cancel" шага "1. Select type". */
    cancelButton: 'app-button[test-id$="_back"]',
    /** Точка радио выбранного типа конфигурации на шаге "1. Select type". */
    buildTypeRadioDot: (type: ReplaceConfigType) =>
      `app-radio[test-id$="_radio_type-${type}"] .dot`,
    /** Тип конфигурации в блоке "CONFIGURATION INFO". */
    typeBadge: '.type-pair app-badge',
  },
  /** Класс выбранного радио. */
  checkedClass: /(^|\s)checked(\s|$)/,
  /** Адрес страницы конфигурации. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  /** Таймаут теста: создание конфигурации визардом, две страницы конфигураций и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    customMenu: '1.1 Открывается дропдаун с опцией "Replace"',
    customWizardTitle: '3.1 Отображается визард замены на шаге "1. SELECT TYPE"',
    customWizardType: '3.1 Визард заменяет custom-конфигурацию: выбран тип "Custom configuration"',
    customClosed: '4.1 Визард закрывается',
    customNotReplaced: '4.1 Custom-конфигурация не заменена: открыта её страница с типом "Custom"',
    extendedPage: '5.1 Открывается страница extended-конфигурации',
    extendedMenu: '6.1 Открывается дропдаун с опцией "Replace"',
    extendedWizardTitle: '8.1 Отображается визард замены на шаге "1. SELECT TYPE"',
  },
  expected: '8.1 Отображается визард замены extended-конфигурации на шаге "1. SELECT TYPE".',
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900658-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900658 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900658 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900658-001: "Replace" показывает модуль заменяемой конфигурации. */
export const CONFIGURATION_REPLACE_MODULE = {
  caseId: CASE_ID,
  title: '"Replace" показывает модуль заменяемой конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а общие данные менять нельзя: Preconditions создают свою ' +
          'Custom ECM-конфигурацию ("Add configuration", sample_config.csv) с меткой прогона; профиль к ней не ' +
          'привязывается — замена не выполняется. Cleanup закрывает визард "Cancel" и удаляет конфигурацию.',
      },
    ],
  },
  buildCustomConfigName,
  replaceOption: 'Replace',
  /** Модуль заменяемой конфигурации. */
  module: 'ECM',
  /** Заголовок окна "EFFECT OF REPLACEMENT" (в DOM — "Effect of replacement", в верхний регистр переводит CSS). */
  disclaimerTitle: /^\s*effect of replacement\s*$/i,
  /** Заголовок шага визарда "1. SELECT TYPE" (в DOM — "1. Select type"). */
  typeStepTitle: /^\s*1\. select type\s*$/i,
  okButton: /^\s*OK\s*$/,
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
    modalButton: 'app-modal-footer app-button',
    /** Видимый шаг визарда замены. */
    wizardStep: 'app-replace-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    /** Бейдж модуля в шаге визарда. */
    moduleBadge: 'app-badge[test-id$="_module"]',
    /** Кнопка "Cancel" визарда. */
    cancelButton: 'app-button[test-id$="_back"]',
  },
  /** Таймаут теста: создание конфигурации визардом, открытие замены и удаление. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; пункт 3.2 приходит фикстурой expectedResult. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace".',
    disclaimer: '2.1 Открывается окно "EFFECT OF REPLACEMENT".',
    wizard: '3.1 Открывается визард замены на шаге "1. SELECT TYPE".',
  },
};

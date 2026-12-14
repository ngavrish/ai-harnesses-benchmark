import { createRunName } from './runData.js';

const CASE_ID = 'AA-900633-001';

/** Ожидаемая вкладка страницы конфигурации (data-model.md ExpectedTab). */
export type ExpectedTab = {
  /** Подпись вкладки из кейса. */
  label: string;
  /** Точная подпись без учёта регистра (регистр задаёт CSS). */
  pattern: RegExp;
  /** Название шага проверки с номером пункта. */
  step: string;
};

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900633 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900633 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900633-001: вкладки "MAIN INFO" и "ECU PROFILES (N)" страницы конфигурации. */
export const CONFIGURATION_PAGE_TABS = {
  caseId: CASE_ID,
  title: 'Страница конфигурации содержит вкладки "MAIN INFO" и "ECU PROFILES (N)"',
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
  /** Вкладки страницы конфигурации в порядке пункта 1.1. */
  tabs: [
    {
      label: 'MAIN INFO',
      pattern: /^\s*main\s+info\s*$/i,
      step: '1.1 На странице конфигурации доступна вкладка "MAIN INFO"',
    },
    {
      label: 'ECU PROFILES (N)',
      pattern: /^\s*ecu\s+profiles\s*\(\d+\)\s*$/i,
      step: '1.1 На странице конфигурации доступна вкладка "ECU PROFILES (N)"',
    },
  ] satisfies ExpectedTab[],
  /** Вкладки страницы конфигурации. */
  tabSelector: 'a.tab',
  /** Адрес страницы конфигурации после клика по имени. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  expected: '1.1 На странице конфигурации доступны вкладки "MAIN INFO" и "ECU PROFILES (N)".',
};

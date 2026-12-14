import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900656-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900656 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900656 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900656-001: переименование конфигурации в имя существующей отклоняется. */
export const CONFIGURATION_RENAME_DUPLICATE = {
  caseId: CASE_ID,
  title: 'Переименование в имя существующей конфигурации показывает ошибку валидации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона; Cleanup закрывает окно ' +
          '"Cancel" и удаляет её. Шаг 5: тултип открывается кликом по значку ошибки (ответ F.41).',
      },
    ],
  },
  buildCustomConfigName,
  /** Имя существующей конфигурации, которое вводится в поле. */
  existingName: 'AAT-REAL Extended ECM',
  /** Заголовок окна; верхний регистр задаёт CSS. */
  wizardTitle: /^\s*Rename configuration\s*$/i,
  tooltipText: /^\s*Name already exists\s*$/,
  /** Тултип раскрыт: у app-tip-content нет класса "hide". */
  tipShownClass: /^(?![\s\S]*\bhide\b)/,
  /** Адрес страницы конфигурации. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  selectors: {
    /** Ссылка с именем конфигурации в строке списка "Configurations". */
    rowName: '.name-cell-title',
    /** Кнопка "Rename" окна переименования. */
    submitButton: 'app-button[test-id$="_submit"]',
    /** Красный круглый значок ошибки поля имени. */
    errorIcon: 'app-field-error-handler app-tip-icon',
    /** Тултип ошибки поля имени. */
    errorTip: 'app-field-error-handler app-tip-content',
  },
  api: {
    /** POST /api/ecuMapConfigs/<id>/rename. */
    rename: /^\/api\/ecuMapConfigs\/\d+\/rename$/i,
  },
  loadTimeoutMs: 60_000,
  /** Таймаут теста: создание конфигурации визардом, переименование и удаление. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; пункт 5.1 приходит фикстурой expectedResult. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    wizard:
      '2.1 Открывается модальное окно "RENAME CONFIGURATION"; поле содержит текущее имя конфигурации.',
    input: '3.1 Поле содержит "AAT-REAL Extended ECM".',
    rejected: '4.1 Отображается ошибка валидации; имя тестовой конфигурации не изменяется.',
  },
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900649-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900649 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900649 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900649-001: "Rename" открывает визард переименования custom/extended-конфигурации. */
export const CONFIGURATION_RENAME_WIZARD = {
  caseId: CASE_ID,
  title: '"Rename" открывает визард переименования custom- и extended-конфигураций',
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
          '"AAT-REAL Extended ECM" не переименовывается: визард закрывается без сохранения.',
      },
    ],
  },
  buildCustomConfigName,
  extendedName: 'AAT-REAL Extended ECM',
  renameOption: 'Rename',
  wizardTitle: 'Rename configuration',
  selectors: {
    /** Пункт раскрытого меню 3dot. */
    menuItem: 'app-context-menu-item',
    /** Название пункта меню. */
    menuItemTitle: '.title',
    /** Содержимое модального окна. */
    modal: '.modal-adaptive-content-holder',
    /** Заголовок модального окна. */
    modalTitle: 'app-modal-title .title',
    /** Поле имени конфигурации в визарде. */
    nameInput: 'input[formcontrolname="name"]',
    /** Кнопка закрытия (крестик) окна. */
    closeButton: 'app-modal-close-button',
    /** Кнопка "Cancel" окна. */
    cancelButton: 'app-button[test-id$="_cancel"]',
  },
  /** Таймаут теста: создание конфигурации визардом, две страницы конфигураций и удаление. */
  testTimeoutMs: 300_000,
  steps: {
    customMenu: '1.1 Открывается дропдаун с опцией "Rename"',
    customWizard: '2.1 Открывается визард переименования custom-конфигурации',
    customClosed: '3.1 Визард закрывается; имя custom-конфигурации не изменяется',
    extendedPage: '4.1 Открывается страница extended-конфигурации',
    extendedMenu: '5.1 Открывается дропдаун с опцией "Rename"',
  },
  expected: '6.1 Открывается визард переименования extended-конфигурации.',
};

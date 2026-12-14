import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900651-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900651 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900651 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей Extended ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900651 Extended ECM r<N> <метка прогона>".
 */
function buildExtendedConfigName(attempt: number): string {
  return createRunName(`AA-900651 Extended ECM r${attempt}`);
}

/** Данные кейса AA-900651-001: "Delete" открывает окно "Delete this configuration?". */
export const CONFIGURATION_DELETE_MODAL = {
  caseId: CASE_ID,
  title:
    '"Delete" открывает модальное окно "Delete this configuration?" для custom- и extended-конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а "AAT-REAL Extended ECM" используется ECU-профилями ' +
          '("Delete" открывает окно "Configuration is in use"): Preconditions создают свои ' +
          'неиспользуемые Custom ECM и Extended ECM-конфигурации ("Add configuration", ' +
          'sample_config.csv) с меткой прогона; Cleanup закрывает окно удаления кнопкой "Cancel" и ' +
          'удаляет их. Общие конфигурации не меняются.',
      },
    ],
  },
  buildCustomConfigName,
  buildExtendedConfigName,
  deleteOption: 'Delete',
  modalTitle: 'Delete this configuration?',
  cancelButton: 'Cancel',
  selectors: {
    /** Пункт раскрытого меню 3dot. */
    menuItem: 'app-context-menu-item',
    /** Название пункта меню. */
    menuItemTitle: '.title',
    /** Окно подтверждения удаления. */
    deleteModal: 'app-delete-modal',
    /** Заголовок модального окна. */
    modalTitle: 'app-modal-title .title',
    /** Кнопка окна. */
    button: 'app-button',
  },
  /** Таймаут теста: создание двух конфигураций визардом, две страницы конфигураций и удаление. */
  testTimeoutMs: 420_000,
  steps: {
    customMenu: '1.1 Открывается дропдаун с опцией "Delete"',
    customModal: '2.1 Открывается модальное окно "Delete this configuration?"',
    customClosed: '3.1 Модальное окно закрывается',
    customNotDeleted: '3.1 Custom-конфигурация не удалена, её страница остаётся открытой',
    extendedPage: '4.1 Открывается страница extended-конфигурации',
    extendedMenu: '5.1 Открывается дропдаун с опцией "Delete"',
  },
  expected: '6.1 Открывается модальное окно "Delete this configuration?".',
};

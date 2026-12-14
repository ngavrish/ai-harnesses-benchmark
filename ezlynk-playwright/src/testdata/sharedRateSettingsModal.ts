import { SHARED_RATE_ROW_HOVER } from './sharedRateRowHover.js';

const CASE_ID = 'AA-900850-001';

/** Данные кейса AA-900850-001: иконка редактирования профиля в строке рейт-тега открывает "RATE SETTINGS". */
export const SHARED_RATE_SETTINGS_MODAL = {
  caseId: CASE_ID,
  title: 'Иконка редактирования профиля открывает модальное окно "RATE SETTINGS"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Рейт-тег из Test Data, строку которого находит родительский page object (AA-900849). */
  rateName: SHARED_RATE_ROW_HOVER.rateName,
  /** Заголовок модального окна так, как он отображается (CSS-верхний регистр). */
  modalTitle: 'RATE SETTINGS',
  /** Текст кнопки закрытия окна без сохранения (Cleanup). */
  cancelText: 'Cancel',
  expected: {
    rateSettings:
      '2.1 Открывается модальное окно "RATE SETTINGS" для изменения описания рейт-тега.',
  },
};

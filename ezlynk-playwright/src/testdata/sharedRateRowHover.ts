import { CAL_ID_SHARE_SCREEN } from './calIdShareScreen.js';

const CASE_ID = 'AA-900849-001';

/** Данные кейса AA-900849-001: кнопки строки рейт-тега при наведении на экране отдельной шары "SHARED BY ME". */
export const SHARED_RATE_ROW_HOVER = {
  caseId: CASE_ID,
  title:
    'При наведении на строку рейт-тега в "SHARED BY ME" появляются удаление шары и иконка редактирования профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID F_SUPERDUTY_1112_67LCA из Test Data — экран его шары открывает родительский page object (AA-900845). */
  calId: CAL_ID_SHARE_SCREEN.calId,
  /** Рейт-тег из Test Data, на строку которого наводится курсор. */
  rateName: 'Unrated',
  /** Текст кнопки удаления шары в строке. */
  deleteShareText: 'Delete share',
  /** Файл иконки редактирования (открывает окно "RATE SETTINGS", AA-900850). */
  editIconFile: 'edit-gray-light.svg',
  expected: {
    deleteShare: '1.1 В строке отображается кнопка удаления шары "Delete share".',
    editIcon: '1.2 В строке отображается иконка редактирования профиля.',
  },
  loadTimeoutMs: CAL_ID_SHARE_SCREEN.loadTimeoutMs,
};

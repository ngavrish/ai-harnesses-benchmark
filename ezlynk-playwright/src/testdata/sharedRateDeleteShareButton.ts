import { CAL_ID_SHARE_SCREEN } from './calIdShareScreen.js';

const CASE_ID = 'AA-900880-001';

/** Данные кейса AA-900880-001: кнопка "Delete share" в записи рейт-тега на экране "Sharing To Techs" > "Cal IDs" > "Rates". */
export const SHARED_RATE_DELETE_SHARE_BUTTON = {
  caseId: CASE_ID,
  title:
    'В записи рейт-тега на экране "Sharing To Techs" > "Cal IDs" > "Rates" есть кнопка "Delete share"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID F_SUPERDUTY_1112_67LCA из Preconditions — экран его шары открывает родительский page object (AA-900845). */
  calId: CAL_ID_SHARE_SCREEN.calId,
  /** Рейт-тег из шага 1 кейса. */
  rateName: 'Unrated',
  /** Текст кнопки удаления шары в записи рейт-тега. */
  deleteShareButtonText: 'Delete share',
  /** Время на пробное нажатие кнопки (проверка готовности к нажатию). */
  actionTimeoutMs: 10000,
  loadTimeoutMs: CAL_ID_SHARE_SCREEN.loadTimeoutMs,
};

const CASE_ID = 'AA-900877-001';

/** Данные кейса AA-900877-001: кнопка "Delete shares" в записи Cal ID на экране "Sharing To Techs" > "Cal IDs". */
export const CAL_ID_DELETE_SHARES_BUTTON = {
  caseId: CASE_ID,
  title: 'В записи Cal ID на экране "Sharing To Techs" > "Cal IDs" есть кнопка "Delete shares"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID из шага 1 кейса. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Текст кнопки удаления шар в записи Cal ID. */
  deleteSharesButtonText: 'Delete shares',
  /** Время на пробное нажатие кнопки (проверка готовности к нажатию). */
  actionTimeoutMs: 10000,
  loadTimeoutMs: 60000,
};

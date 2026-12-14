const CASE_ID = 'AA-900874-001';

/** Данные кейса AA-900874-001: кнопка "Delete shares" в записи техника B на вкладке "SHARED BY ME". */
export const SHARED_BY_ME_DELETE_SHARES_BUTTON = {
  caseId: CASE_ID,
  title: 'В записи техника на экране "Sharing To Techs" есть кнопка "Delete shares"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя компании техника B в списке "SHARED BY ME". */
  technicianBName: 'AAT-ECU Tech B',
  /** Текст кнопки удаления шар в записи техника. */
  deleteSharesButtonText: 'Delete shares',
  loadTimeoutMs: 60000,
};

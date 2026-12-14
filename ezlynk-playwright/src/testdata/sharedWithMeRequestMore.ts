const CASE_ID = 'AA-900873-001';

/** Данные кейса AA-900873-001: "Request More" на экране шары Cal ID во вкладке "SHARED WITH ME" техника B. */
export const SHARED_WITH_ME_REQUEST_MORE = {
  caseId: CASE_ID,
  title: '"Request More" на экране шары "SHARED WITH ME" открывает окно с информацией о технике',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID стартовой страницы кейса. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Рейт-тег строки, в которой нажимается "Request More" (есть на каждом экране шары). */
  rateTag: 'Unrated',
  requestMoreText: 'Request More',
  /** Заголовок окна из ожидаемого результата 1.1. */
  windowTitle: 'REQUEST MORE',
  /**
   * Формирует текст окна из ожидаемого результата 1.1.
   * @param calId Cal ID шары.
   * @returns Ожидаемый текст.
   */
  buildMessage: (calId: string): string =>
    `To request more uses for the profiles within Cal ID ${calId} please contact the technician:`,
  phoneLabel: 'Contact phone',
  emailLabel: 'Email',
  loadTimeoutMs: 60000,
};

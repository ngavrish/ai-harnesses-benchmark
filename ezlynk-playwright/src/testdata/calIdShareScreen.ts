const CASE_ID = 'AA-900845-001';
const SHARED_BY_ME_API = '/api/ecuProfileSharing/shareGroups/byme';
const SHARED_BY_ME_ROUTE = '/wp/sharing/byme';

/** Данные кейса AA-900845-001: нажатие Cal ID в списке шар техника B открывает экран отдельной шары. */
export const CAL_ID_SHARE_SCREEN = {
  caseId: CASE_ID,
  title: 'Нажатие на Cal ID открывает экран отдельной шары',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID из шага 1 кейса. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  routes: {
    /**
     * Формирует путь экрана отдельной шары Cal ID техника B.
     * @param companyId Id компании техника B.
     * @returns Путь страницы.
     */
    buildCalIdShare: (companyId: number): string => `${SHARED_BY_ME_ROUTE}/${companyId}/calId`,
  },
  api: {
    /**
     * Формирует путь запроса деталей отдельной шары Cal ID техника B.
     * @param companyId Id компании техника B.
     * @returns Путь запроса.
     */
    buildCalIdShare: (companyId: number): string => `${SHARED_BY_ME_API}/${companyId}/calId`,
  },
  loadTimeoutMs: 60000,
};

const CASE_ID = 'AA-900842-001';

/** Данные кейса AA-900842-001: хлебные крошки списка шар от техника A в "SHARED WITH ME". */
export const SHARED_WITH_ME_BREADCRUMBS = {
  caseId: CASE_ID,
  title:
    'Хлебные крошки на экране списка шар от техника в "SHARED WITH ME" открывают предыдущие страницы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Страницы шар, которые называют хлебные крошки списка шар от техника A: название крошки → путь страницы.
   * Крошка с названием вне этого списка — страница, которую кейс не описывает.
   */
  sharePages: [{ title: 'ECU Profiles shared with me', route: '/wp/sharing/withme' }],
  api: {
    sharedWithMeList: '/api/ecuProfileSharing/shareGroups/withme',
  },
  loadTimeoutMs: 60000,
};

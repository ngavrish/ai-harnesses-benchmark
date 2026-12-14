const CASE_ID = 'AA-900838-001';

/** Данные кейса AA-900838-001: хлебные крошки списка шар с техником B в "SHARED BY ME". */
export const SHARED_BY_ME_BREADCRUMBS = {
  caseId: CASE_ID,
  title:
    'Хлебные крошки на экране списка шар с техником в "SHARED BY ME" открывают предыдущие страницы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Страницы шар, которые называют хлебные крошки списка шар техника B: название крошки → путь страницы.
   * Крошка с названием вне этого списка — страница, которую кейс не описывает.
   */
  sharePages: [{ title: 'ECU Profiles shared by me', route: '/wp/sharing/byme' }],
  api: {
    sharedByMeList: '/api/ecuProfileSharing/shareGroups/byme',
  },
  loadTimeoutMs: 60000,
};

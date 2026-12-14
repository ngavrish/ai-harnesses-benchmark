const CASE_ID = 'AA-900833-001';

/** Данные кейса AA-900833-001: страница "Sharing To Techs" техника A. */
export const SHARING_TO_TECHS = {
  caseId: CASE_ID,
  title: 'Страница "Sharing To Techs" открывается на вкладке "SHARED BY ME" с кнопкой "New share"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  menuItem: 'Sharing To Techs',
  /** Видимое название вкладки (верхний регистр задаёт CSS). */
  sharedByMeTab: 'SHARED BY ME',
  newShareButtonText: 'New share',
  routes: {
    sharedByMe: '/wp/sharing/byme',
  },
  api: {
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
  },
  loadTimeoutMs: 60000,
};

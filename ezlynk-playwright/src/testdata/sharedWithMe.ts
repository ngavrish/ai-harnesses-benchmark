const CASE_ID = 'AA-900834-001';

/** Данные кейса AA-900834-001: вкладка "SHARED WITH ME" страницы "Sharing To Techs" техника A. */
export const SHARED_WITH_ME = {
  caseId: CASE_ID,
  title: 'На вкладке "SHARED WITH ME" нет кнопки "New share"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Видимое название вкладки (верхний регистр задаёт CSS). */
  sharedWithMeTab: 'SHARED WITH ME',
  newShareButtonText: 'New share',
  routes: {
    sharedWithMe: '/wp/sharing/withme',
  },
  api: {
    sharedWithMe: '/api/ecuProfileSharing/shareGroups/withme',
  },
  loadTimeoutMs: 60000,
};

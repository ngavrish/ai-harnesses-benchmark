const CASE_ID = 'AA-900846-001';
const SHARED_BY_ME_API = '/api/ecuProfileSharing/shareGroups/byme';
const SHARED_BY_ME_ROUTE = '/wp/sharing/byme';

/** Страница шар, которую называет хлебная крошка: название крошки, путь страницы и запрос её загрузки. */
export type CalIdShareCrumbPage = {
  title: string;
  route: string;
  api: string;
};

/** Данные кейса AA-900846-001: хлебные крошки экрана отдельной шары Cal ID техника B. */
export const CAL_ID_SHARE_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки на экране отдельной шары открывают предыдущие страницы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Формирует страницы шар, которые называют хлебные крошки экрана отдельной шары, от ближайшей к дальней.
   * Ближайшая — экран списка шар с техником B, следующая — вкладка "SHARED BY ME" страницы "Sharing To Techs".
   * @param technicianName Имя техника B (название ближайшей крошки).
   * @param companyId Id компании техника B.
   * @returns Страницы крошек: название → путь и запрос загрузки.
   */
  buildCrumbPages: (technicianName: string, companyId: number): CalIdShareCrumbPage[] => [
    {
      title: technicianName,
      route: `${SHARED_BY_ME_ROUTE}/${companyId}`,
      api: `${SHARED_BY_ME_API}/${companyId}`,
    },
    { title: 'ECU Profiles shared by me', route: SHARED_BY_ME_ROUTE, api: SHARED_BY_ME_API },
  ],
  loadTimeoutMs: 60000,
};

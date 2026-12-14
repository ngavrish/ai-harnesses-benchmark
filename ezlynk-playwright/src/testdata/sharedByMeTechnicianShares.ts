const CASE_ID = 'AA-900837-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900837-001: техник A выбирает техника B на вкладке "SHARED BY ME". */
export const SHARED_BY_ME_TECHNICIAN_SHARES = {
  caseId: CASE_ID,
  title: 'Выбор техника B на вкладке "SHARED BY ME" открывает список шар, созданных для техника B',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя аккаунта техника A в боковом меню. */
  technicianAName: 'autotester',
  /** Первая хлебная крошка списка шар техника: раздел шар текущего пользователя. */
  sharedByMeBreadcrumb: 'ECU Profiles shared by me',
  /** Имя компании техника B в списке и хлебных крошках. */
  technicianBName: 'AAT-ECU Tech B',
  /** Cal ID из Test Data, которыми техник A поделился с техником B. */
  sharedCalIds: ['F_SUPERDUTY_1112_67LCA', 'R672350BCA'],
  /**
   * Читает Email техника B из окружения.
   * @returns Адрес техника B.
   */
  readTechnicianBEmail: (): string => readEnv('TECH_B_EMAIL'),
  routes: {
    sharedByMe: '/wp/sharing/byme',
  },
  api: {
    sharedByMeList: '/api/ecuProfileSharing/shareGroups/byme',
  },
  expected: {
    listOpened: '2.1 Открывается список шар техника B.',
  },
  loadTimeoutMs: 60000,
};

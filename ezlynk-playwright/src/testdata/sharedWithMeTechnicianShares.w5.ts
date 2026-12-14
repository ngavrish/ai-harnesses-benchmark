const CASE_ID = 'AA-900841-001';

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

/** Данные кейса AA-900841-001: техник B выбирает техника A на вкладке "SHARED WITH ME". */
export const SHARED_WITH_ME_TECHNICIAN_SHARES = {
  caseId: CASE_ID,
  title: 'Выбор техника в "SHARED WITH ME" открывает список шар от этого техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя компании техника A в списке "SHARED WITH ME" и хлебных крошках. */
  technicianAName: 'autotester',
  /** Имя аккаунта техника B в боковом меню. */
  technicianBName: 'AAT-ECU Tech B',
  /** Первая хлебная крошка списка шар: раздел шар, полученных текущим пользователем. */
  sharedWithMeBreadcrumb: 'ECU Profiles shared with me',
  /** Test Data: Cal ID и профили, которыми техник A поделился с техником B. */
  sharedProfiles: {
    F_SUPERDUTY_1112_67LCA: [
      'AAT-REAL ECMTCM 1',
      'AAT-REAL ECMTCM public',
      'AAT-REAL ECM only',
      'AAT-REAL pub 3',
      'AAT-REAL pub 4',
      'AAT-REAL pub 5',
    ],
    R672350BCA: ['AAT-REAL RAM 4MB'],
  } as Record<string, string[]>,
  /**
   * Читает Email техника A из окружения.
   * @returns Адрес техника A.
   */
  readTechnicianAEmail: (): string => readEnv('TECH_A_EMAIL'),
  routes: {
    sharedWithMe: '/wp/sharing/withme',
  },
  api: {
    sharedWithMeList: '/api/ecuProfileSharing/shareGroups/withme',
    /** Список профилей окна "ECU PROFILES SHARED WITH ME", который приложение запрашивает при открытии окна. */
    sharedWithMeProfiles: '/api/ecuProfileSharing/withme/ecuProfiles',
  },
  loadTimeoutMs: 60000,
  /** Бюджет теста: вход техником B и загрузка списков шар на стенде. */
  testTimeoutMs: 240000,
};

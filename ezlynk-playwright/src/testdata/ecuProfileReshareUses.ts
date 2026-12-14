/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900889-001';
const SHARED_BY_ME_API = '/api/ecuProfileSharing/shareGroups/byme';

/**
 * Данные кейса AA-900889-001: после удаления шары рейт-тега "Unrated" Cal ID F_SUPERDUTY_1112_67LCA
 * технику B и её пересоздания с "Add uses:" 0 значение uses прежнее.
 */
export const ECU_PROFILE_RESHARE_USES = {
  caseId: CASE_ID,
  title: 'При пересоздании шары для техника, Cal ID и рейт-тега число uses восстанавливается',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Читает Email техника B из окружения.
   * @returns Адрес техника B.
   */
  readTechnicianBEmail: (): string => readRequiredEnv('TECH_B_EMAIL'),
  /** Имя техника B из Test Data: по нему ищется строка на вкладке "SHARED BY ME". */
  technicianBName: 'AAT-ECU Tech B',
  calId: 'F_SUPERDUTY_1112_67LCA',
  rateName: 'Unrated',
  /** Id рейт-тега "Unrated" на стенде (ecuProfileRate.id, shareGroups[].ecuProfileRateId). */
  unratedRateId: 21,
  /** Профили Test Data, которые должны быть в шаре "Unrated" до шага 1. */
  caseProfiles: [
    'AAT-REAL ECMTCM 1',
    'AAT-REAL ECMTCM public',
    'AAT-REAL ECM only',
    'AAT-REAL pub 3',
    'AAT-REAL pub 4',
    'AAT-REAL pub 5',
  ],
  /** Папки дерева "3. SELECT PROFILES" до профилей Test Data (профили без записи лежат в корне Cal ID). */
  profileFolders: {
    'AAT-REAL pub 3': ['AAT-REAL Target folder', 'AAT-REAL Folder with content'],
    'AAT-REAL pub 4': [
      'AAT-REAL Target folder',
      'AAT-REAL Folder with content',
      'AAT-REAL Nested folder',
    ],
  } as Record<string, string[]>,
  deleteText: 'Delete',
  deleteShareModalTitle: /^\s*delete share\s*$/i,
  routes: { sharedByMe: '/wp/sharing/byme' },
  api: {
    sharedByMe: SHARED_BY_ME_API,
    /**
     * Формирует путь списка шар Cal ID техника B.
     * @param companyId Id компании техника B.
     * @returns Путь запроса.
     */
    buildTechnicianShares: (companyId: number): string => `${SHARED_BY_ME_API}/${companyId}`,
    /**
     * Формирует путь экрана отдельной шары Cal ID техника B.
     * @param companyId Id компании техника B.
     * @returns Путь запроса.
     */
    buildCalIdShare: (companyId: number): string => `${SHARED_BY_ME_API}/${companyId}/calId`,
    sharedProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    deleteShare: '/api/ecuProfileSharing/ecuProfiles',
  },
  /** Размер страницы чтения уровня дерева шары через API. */
  sharedTreePageSize: 100,
  loadTimeoutMs: 60_000,
  operationTimeoutMs: 120_000,
  /** Таймаут теста: удаление шары и до двух проходов визарда "NEW SHARE" (тест и Cleanup). */
  testTimeoutMs: 360_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    restored: '3.1 Значение uses восстановлено до значения, которое было до удаления шары.',
  },
};

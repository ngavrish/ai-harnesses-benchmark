import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-900684-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900684-001: в чужом профиле, расшаренном технику B с тиром "Full access",
 * в ECU Editor доступны все мапы.
 */
export const SHARED_FULL_ACCESS_MAPS = {
  caseId: CASE_ID,
  title: 'В чужом профиле с доступом "Full access" доступны все мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" и его шара общему технику B — общие данные стенда: кейс идёт на ' +
          'собственной public-копии профиля с меткой прогона (копия сохраняет все тиры), ' +
          'расшаренной технику B через окно "MY SHARED ECU PROFILES".',
      },
    ],
  },
  /** Адрес стенда и учётные данные техника B читаются только из окружения. */
  get recipientCredentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  /** Учётные данные техника A ("autotester") читаются только из окружения. */
  get ownerCredentials(): { email: string; password: string } {
    return {
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  calId: CAL_ID,
  /** Профиль из кейса (общие данные): только копируется. */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Собственная public-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900684'),
  fullAccessTier: 'Full access',
  /** Тир, который Cleanup кейса выбирает в окне "MY SHARED ECU PROFILES". */
  cleanupTier: 'Tier #3',
  /** Корни дерева мап профиля с модулями ECM и TCM. */
  mapRoots: ['ECM MAPS', 'TCM MAPS'],
  /** Мапа TCM верхнего уровня, которая открывается из дерева (строки параметров). */
  sampleMap: { root: 'TCM MAPS', name: 'RPM Limits' },
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  menu: { openInEditor: 'Open in Editor', delete: 'Delete' },
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    profileMaps: '/api/ECUProfileMaps/',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** Начало пути списка папки: дальше `<public|draft>/<Cal ID>`. */
    listBase: '/api/ECUProfile/list/',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  loginTimeoutMs: 60_000,
  /** Одна попытка выбора портала (клик "Access now" или переход с транзитной страницы). */
  portalAttemptMs: 30_000,
  /** Выбор портала целиком: стенд под нагрузкой обрабатывает клик дольше минуты. */
  portalTimeoutMs: 180_000,
  /** Списки шар, PUT шары, публикация и открытие ECU Editor бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  editorTimeoutMs: 120_000,
  treePollingMs: 1_000,
  /** Две сессии, копия с публикацией, три окна шаринга и ECU Editor. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    allMaps: '1.1 Доступны все мапы.',
  },
};

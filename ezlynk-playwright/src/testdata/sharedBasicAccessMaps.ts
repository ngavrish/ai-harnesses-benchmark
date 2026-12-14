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

const CASE_ID = 'AA-900685-001';
const CAL_ID = 'R672350BCA';

/**
 * Данные кейса AA-900685-001: в чужом профиле, расшаренном технику B с тиром "Basic access",
 * в ECU Editor нет доступных мап.
 */
export const SHARED_BASIC_ACCESS_MAPS = {
  caseId: CASE_ID,
  title: 'В чужом профиле с доступом "Basic access" нет доступных мап',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL RAM 4MB" и его шара общему технику B — общие данные стенда: кейс идёт на ' +
          'собственной public-копии профиля с меткой прогона, расшаренной технику B через окно ' +
          '"MY SHARED ECU PROFILES" с тиром "Basic access".',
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
  sourceProfileName: 'AAT-REAL RAM 4MB',
  /** Собственная public-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL RAM 4MB AA-900685'),
  basicAccessTier: 'Basic access',
  /** Корень дерева мап профиля ECM-only. */
  mapRoot: 'ECM MAPS',
  /** Плейсхолдер ECU Editor вместо списка мап при "Basic access". */
  placeholderText:
    'No maps are available to you. If you have any questions, please contact the profile owner.',
  /** Начало текста плейсхолдера: по нему плейсхолдер отличается от остальных подсказок панели. */
  placeholderMarker: 'No maps are available to you',
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '[id^="main_menu_"][id$="_title"]',
  menu: { copy: 'Copy', publish: 'Publish', openInEditor: 'Open in Editor', delete: 'Delete' },
  stepTitles: {
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  routes: {
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    profileMaps: '/api/ECUProfileMaps/',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** Начало пути списка папки: дальше `<public|draft>/<Cal ID>`. */
    listBase: '/api/ECUProfile/list/',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  loginTimeoutMs: 60_000,
  /** Списки шар, PUT шары, публикация и открытие ECU Editor бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  editorTimeoutMs: 120_000,
  /** Две сессии, копия с публикацией, два окна шаринга и ECU Editor. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noMaps: '1.1 Нет доступных мап.',
  },
};

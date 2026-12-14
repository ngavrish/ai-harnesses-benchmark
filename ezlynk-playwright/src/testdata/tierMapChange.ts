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

const CASE_ID = 'AA-900705-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900705-001: после того как владелец добавил мапу "Traction Control" в тир "Tier #1"
 * на экране "Manage tiers", список мап в ECU Editor техника B, которому профиль расшарен с этим тиром,
 * меняется в соответствии с сохранённым выбором.
 */
export const TIER_MAP_CHANGE = {
  caseId: CASE_ID,
  title:
    'После изменения доступа к мапам тира список доступных мап в ECU Editor для этого тира меняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM public", его тиры и шары общему технику B — общие данные стенда, а "Tier #1" ' +
          'у него пуст: кейс идёт на собственной public-копии профиля с меткой прогона (копия сохраняет ' +
          'тиры), владелец кладёт в её "Tier #1" только "Vehicle Speed Limits" и шарит копию технику B ' +
          'с этим тиром. Cleanup (снять "Traction Control") выполняется удалением копии вместе с её тирами.',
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
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Собственная public-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM public AA-900705'),
  /** Тир кейса. */
  caseTier: 'Tier #1',
  /** Мапа тира в Preconditions ("сначала только Vehicle Speed Limits"). */
  initialMap: 'Vehicle Speed Limits',
  /** Мапа, которую владелец отмечает в тире на шаге 1. */
  addedMap: 'Traction Control',
  /** Корень дерева мап, в котором лежат мапы тира. */
  mapRoot: 'ECM MAPS',
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  /** Узлы дерева экрана "Manage tiers": id `tiers_menu_<id каталога>_title`. */
  tierTreeTitles: '[id^="tiers_menu_"][id$="_title"].menu-item-name',
  menu: { openInEditor: 'Open in Editor', delete: 'Delete', manageTiers: 'Manage tiers' },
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
    /** Список тиров экрана "Manage tiers": GET /api/ECUProfile/<id>/ECUProfileTiers/listWithMap/. */
    tiersList: /\/api\/ECUProfile\/\d+\/ECUProfileTiers\/listWithMap\/?$/,
    /** Автосохранение доступа тира к мапе: PUT /api/ECUProfileTiers/<tierId>/addCatalogs. */
    addCatalogs: /\/api\/ECUProfileTiers\/\d+\/addCatalogs$/,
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
  /** Две сессии, копия с публикацией, два открытия "Manage tiers", окна шаринга и ECU Editor получателя. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    treeChanged:
      '2.1 Список доступных мап в ECU Editor для данного тира изменился в соответствии с сохранённым выбором.',
  },
};

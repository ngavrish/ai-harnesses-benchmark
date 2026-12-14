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

const CASE_ID = 'AA-900689-002';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900689-002: копия, которую техник B создал из профиля техника A после смены тира шары
 * оригинала с "Tier #3" на "Full access", получает мапы "Full access".
 */
export const COPY_TIER_AFTER_CHANGE = {
  caseId: CASE_ID,
  title: 'Копия, созданная после смены тира оригинала, получает мапы нового тира',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1", его тиры и шара общему технику B — общие данные стенда, а "Tier #3" у ' +
          'него пуст: профиль-оригинал кейса — собственная public-копия "AAT-REAL ECMTCM 1" с меткой ' +
          'прогона, владелец добавляет в её "Tier #3" мапы "Vehicle Speed Limits" и "Traction Control" ' +
          'и шарит её технику B с этим тиром; тир в шагах 1–2 меняется у шары этой копии. Имя копии ' +
          '"AA-900689 copy FA" получает метку прогона.',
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
  /** Профиль-оригинал кейса: собственная public-копия техника A с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900689'),
  /** Копия кейса, которую техник B создаёт из расшаренного оригинала в шаге 3. */
  copyName: createRunName('AA-900689 copy FA'),
  /** Кастомный тир кейса и мапы, которые владелец добавляет в него в Preconditions. */
  caseTier: 'Tier #3',
  /** Новый тир оригинала (шаг 1). */
  newTier: 'Full access',
  tierMaps: ['Vehicle Speed Limits', 'Traction Control'],
  /** Корень дерева мап, в котором лежат мапы тира. */
  mapRoot: 'ECM MAPS',
  /** Мапа "Full access" вне "Tier #3": корень TCM и мапа верхнего уровня со строками параметров. */
  fullAccessMap: { root: 'TCM MAPS', name: 'RPM Limits' },
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  /** Узлы дерева экрана "Manage tiers": id `tiers_menu_<id каталога>_title`. */
  tierTreeTitles: '[id^="tiers_menu_"][id$="_title"].menu-item-name',
  menu: {
    openInEditor: 'Open in Editor',
    delete: 'Delete',
    manageTiers: 'Manage tiers',
    editableCopy: 'Create editable copy',
  },
  /** Окно "CREATE EDITABLE COPY" ECU Editor. */
  copyModal: { host: 'app-ecu-profile-editable-copy-modal', createButton: 'Create' },
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    editor: '/wp/ecueditor/',
  },
  api: {
    profileMaps: '/api/ECUProfileMaps/',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /** Начало пути списка папки: дальше `<public|draft>/<Cal ID>`. */
    listBase: '/api/ECUProfile/list/',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Создание редактируемой копии: POST /api/ECUProfile/Drafts. */
    editableCopy: '/api/ECUProfile/Drafts',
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
  /** Две сессии, копия с публикацией, Manage tiers, шаринг, две смены тира и три открытия ECU Editor. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    fullAccessMaps:
      '4.1 Для копии доступны мапы из "Full access" — тира, действовавшего на момент создания копии; ' +
      'набор мап не ограничен тиром "Tier #3".',
  },
};

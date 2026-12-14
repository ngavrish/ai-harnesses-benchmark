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

const CASE_ID = 'AA-900687-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900687-001: после смены владельцем тира шары профиля с "Tier #3" ("tier1") на другой
 * кастомный тир "Tier #1" ("tier2") получателю доступны мапы "Tier #1", а мапы "Tier #3" недоступны.
 */
export const TIER_CHANGE_MAPS = {
  caseId: CASE_ID,
  title:
    'После смены владельцем тира профиля получателю доступны мапы нового тира, а мапы прежнего тира недоступны',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'По ответу заказчика (H) новый тир — не "Full access" (в нём все мапы), а другой кастомный тир ' +
          '"Tier #1" без мап "Tier #3". "AAT-REAL ECMTCM 1", его тиры и шара общему технику B — общие ' +
          'данные стенда, кастомные тиры у него пусты: кейс идёт на собственной public-копии профиля с ' +
          'меткой прогона; владелец добавляет в её "Tier #3" мапы "Vehicle Speed Limits" и "Traction ' +
          'Control", в "Tier #1" — мапу "Diagnostic Codes" и шарит копию технику B с тиром "Tier #3".',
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
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900687'),
  /** Прежний тир шары ("tier1") и мапы, которые владелец добавляет в него в Preconditions. */
  caseTier: 'Tier #3',
  tierMaps: ['Vehicle Speed Limits', 'Traction Control'],
  /** Новый тир шары ("tier2", ответ заказчика H) и его мапы — не из "Tier #3". */
  newTier: 'Tier #1',
  newTierMaps: ['Diagnostic Codes'],
  /** Корень дерева мап, в котором лежат мапы тиров. */
  mapRoot: 'ECM MAPS',
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  /** Узлы дерева экрана "Manage tiers": id `tiers_menu_<id каталога>_title`. */
  tierTreeTitles: '[id^="tiers_menu_"][id$="_title"].menu-item-name',
  /** Заголовок секции окна "MY SHARED ECU PROFILES" с уже расшаренными профилями. */
  alreadySharedTitle: 'ALREADY SHARED',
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
  /** Две сессии, копия с публикацией, Manage tiers, шаринг, две смены тира и ECU Editor получателя. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '1.1 Открывается окно "MY SHARED ECU PROFILES" с секцией "ALREADY SHARED".',
    tierSelected: '2.1 Для профиля выбран тир "tier2" ("Tier #1").',
    modalClosed: '3.1 Окно закрывается.',
    newTierMaps: '4.1 Доступны мапы, которые владелец добавил в "tier2" ("Tier #1").',
    oldTierMaps: '4.2 Мапы, доступные только в прежнем "tier1" ("Tier #3"), больше недоступны.',
  },
};

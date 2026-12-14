import { createRunName } from './runData.w5.js';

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

const CASE_ID = 'AA-900689-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900689-001: копия, которую техник B создал из профиля техника A, расшаренного с тиром
 * "Tier #3", после смены тира оригинала на "Full access" сохраняет мапы "Tier #3".
 */
export const COPY_TIER_BEFORE_CHANGE = {
  caseId: CASE_ID,
  title:
    'Копия, созданная до смены тира оригинала, сохраняет мапы тира, действовавшего на момент создания копии',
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
          'и шарит её технику B с этим тиром; тир в шагах 2–3 меняется у шары этой копии. Имя копии ' +
          '"AA-900689 copy T3" получает метку прогона.',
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
  /** Копия кейса, которую техник B создаёт из расшаренного оригинала в шаге 1. */
  copyName: createRunName('AA-900689 copy T3'),
  /** Кастомный тир кейса и мапы, которые владелец добавляет в него в Preconditions. */
  caseTier: 'Tier #3',
  /** Новый тир оригинала (шаг 2). */
  newTier: 'Full access',
  tierMaps: ['Vehicle Speed Limits', 'Traction Control'],
  /** Корень дерева мап, в котором лежат мапы тира. */
  mapRoot: 'ECM MAPS',
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  /** Узлы дерева экрана "Manage tiers": id `tiers_menu_<id каталога>_title`. */
  tierTreeTitles: '[id^="tiers_menu_"][id$="_title"].menu-item-name',
  menu: {
    openInEditor: 'Open in Editor',
    delete: 'Delete',
    copy: 'Copy',
    publish: 'Publish',
    manageTiers: 'Manage tiers',
    editableCopy: 'Create editable copy',
  },
  /** Заголовки шагов визарда "Publish" (публикация в корень PUBLIC). */
  publishSteps: {
    folder: /^\s*1\. Select folder to publish\s*$/i,
    confirm: /^\s*2\. Confirm publishing\s*$/i,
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
    /** Каталог мап и тиры профиля: ECU Editor сам запрашивает GET /api/ECUProfileMaps/<id> при открытии. */
    profileMaps: '/api/ECUProfileMaps/',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Имя по умолчанию окна "Copy": PUT /api/ECUProfile/CopyName. */
    copyName: '/api/ECUProfile/CopyName',
    /** Создание копии ("Copy" и "Create editable copy"): POST /api/ECUProfile/Drafts. */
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
  /** Прокрутка колёсиком при догрузке порций таблицы папки. */
  listWheelPx: 2_000,
  /** Сколько ждать новой порции строк после прокрутки таблицы. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз открывать папку заново, если строки нет (оборванная порция, шара ещё не дошла). */
  folderOpenAttempts: 3,
  /** Сколько порций секций окна "MY SHARED ECU PROFILES" (по 30) догружать в поисках строки. */
  modalMaxPortions: 10,
  /** Две сессии, копия с публикацией, Manage tiers, шаринг, две смены тира и три открытия ECU Editor. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tierMaps: '4.1 Для копии доступны мапы из "Tier #3", как на момент создания копии.',
  },
};

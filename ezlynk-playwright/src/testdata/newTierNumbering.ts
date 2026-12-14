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

const CASE_ID = 'AA-900700-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900700-001: новый тир, созданный кнопкой "+" на экране "Manage tiers" ECU Editor,
 * получает имя "Tier #N", где N на единицу больше наибольшего числа в именах тиров "Tier #".
 */
export const NEW_TIER_NUMBERING = {
  caseId: CASE_ID,
  title:
    'Новый тир создаётся с именем "Tier #N", где N — следующее число после максимального у существующих тиров',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" и его тиры — общие данные стенда (у него уже есть Tier #4..#7): кейс идёт ' +
          'на собственной draft-копии профиля с меткой прогона (копия сохраняет тиры), лишние тиры копии ' +
          'удаляются в Preconditions. Пункт 3dot тира на стенде называется "Remove", а не "Delete".',
      },
    ],
  },
  /** Учётные данные техника A ("autotester") читаются только из окружения. */
  get credentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  calId: CAL_ID,
  /** Профиль из кейса (общие данные): только копируется. */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Собственная draft-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900700'),
  /** Кастомные тиры кейса: "Tier #1", "Tier #3" и переименованный "Tier #2". */
  caseTiers: ['Tier #1', 'AA-900702 tier', 'Tier #3'],
  /** Префикс и шаблон имён нумерованных тиров. */
  tierPrefix: 'Tier #',
  tierNumberPattern: /^Tier #(\d+)$/,
  /** N+1 из данных кейса. */
  expectedTierNumber: 4,
  menu: {
    copy: 'Copy',
    delete: 'Delete',
    openInEditor: 'Open in Editor',
    profileInfo: 'Profile info',
    manageTiers: 'Manage tiers',
    remove: 'Remove',
  },
  routes: {
    onboarding: '/wp/onboarding',
    ecuProfiles: '/wp/ecuProfile/list/public',
    editor: '/wp/ecueditor/',
  },
  api: {
    /** Начало пути списка папки: дальше `<public|draft>/<Cal ID>`. */
    listBase: '/api/ECUProfile/list/',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Список тиров экрана "Manage tiers": GET /api/ECUProfile/<id>/ECUProfileTiers/listWithMap/. */
    tiersList: /\/api\/ECUProfile\/\d+\/ECUProfileTiers\/listWithMap\/?$/,
    /** Создание тира кнопкой "+": POST /api/ECUProfileTiers/add (тело ответа пустое). */
    addTier: /\/api\/ECUProfileTiers\/add$/,
    /** Удаление тира: DELETE /api/ECUProfileTiers/<profileId>/<tierId>. */
    removeTier: /\/api\/ECUProfileTiers\/\d+\/\d+$/,
  },
  /** Одна попытка выбора портала и выбор целиком (стенд под нагрузкой теряет клик "Access now"). */
  portalAttemptMs: 30_000,
  portalTimeoutMs: 180_000,
  /** Копирование, списки и открытие ECU Editor бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  editorTimeoutMs: 120_000,
  /** Копия, два открытия ECU Editor, удаление тиров и копии. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    // Текст 4.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};

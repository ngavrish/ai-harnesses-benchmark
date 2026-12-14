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

const CASE_ID = 'AA-900359-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const PUBLIC_FOLDER = `/wp/ecuProfile/list/public/${CAL_ID}`;
const DRAFT_FOLDER = `/wp/ecuProfile/list/draft/${CAL_ID}`;
const LIST_QUERY = '?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0';

/** Данные кейса AA-900359-001: окно "Add uses" считает общее количество использований. */
export const ECU_PROFILE_ADD_USES_MODAL = {
  caseId: CASE_ID,
  /** Остаток uses техника B по рейт-тегу копии общий для аккаунта: тест восстанавливает его и идёт отдельно. */
  title: '"Add uses" открывает модальное окно с расчётом общего количества использований @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профиль "AAT-REAL ECMTCM public" — общие данные стенда, уже расшаренные технику B ' +
          'с сотнями uses: кейс идёт на собственной public-копии с меткой прогона и рейт-тегом ' +
          '"Rate Y", чтобы остаток uses техника B после шары был ровно 2.',
      },
    ],
  },
  /**
   * Адрес стенда из окружения.
   * @returns Базовый адрес AA web.
   */
  readBaseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /**
   * Email техника B из окружения.
   * @returns Адрес техника B.
   */
  readTechBEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  calId: CAL_ID,
  /** Общий профиль стенда: только источник копии, сам не меняется. */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Собственная public-копия кейса; стартовая страница — её вкладка "TECH-TO-TECH SHARING". */
  profileName: createRunName('AA-900359-001 add uses'),
  /** Рейт-тег копии: другие тесты его не используют, у техника B по нему 0 uses. */
  rateTag: 'Rate Y',
  techBName: 'AAT-ECU Tech B',
  /** "Add uses:" при создании шары — остаток uses техника B. */
  sharedUses: 2,
  /** Значение поля "Uses to add" шага 2. */
  usesToAdd: 3,
  /** "Total uses" после шага 2: 2 + 3. */
  totalUses: 5,
  texts: {
    addUses: 'Add uses',
    modalTitle: 'Add uses',
    usesLeft: 'Uses left',
    usesToAdd: 'Uses to add',
    totalUses: 'Total uses',
    submit: 'Submit',
    unshare: 'Unshare',
    stopSharing: 'Stop sharing',
    delete: 'Delete',
    next: 'Next',
    share: 'Share with technician',
    emailPlaceholder: 'Enter technician email',
  },
  /** Элементы, которые делают поле редактируемым. */
  editableSelector: 'input, textarea, select, [contenteditable="true"]',
  routes: {
    /**
     * Вкладка "INFO" профиля.
     * @param folder Вкладка раздела ECU Profiles.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildInfo: (folder: 'public' | 'draft', id: number): string =>
      `${folder === 'public' ? PUBLIC_FOLDER : DRAFT_FOLDER}/profile/${id}/info`,
    /**
     * Вкладка "TECH-TO-TECH SHARING" public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildSharing: (id: number): string => `${PUBLIC_FOLDER}/profile/${id}/sharing`,
    /**
     * Экран рейт-тегов Cal ID в записи техника на странице "SHARED BY ME".
     * @param companyId Компания техника.
     * @param share Запись Cal ID шары.
     * @returns Путь экрана.
     */
    buildCalIdShare: (companyId: number, share: { id: number; type: number }): string =>
      `/wp/sharing/byme/${companyId}/calId?id=${share.id}&type=${share.type}`,
  },
  api: {
    /**
     * Полный список корня папки Cal ID.
     * @param folder Вкладка раздела ECU Profiles.
     * @returns Путь API.
     */
    buildFolderList: (folder: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${folder}/${CAL_ID}${LIST_QUERY}`,
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
    uses: '/api/ecuProfileSharing/uses',
    share: '/api/ecuProfileSharing/share',
    changeUses: '/api/ecuProfileSharing/uses/change',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Список Cal ID, расшаренных технику.
     * @param companyId Компания техника.
     * @returns Путь API.
     */
    buildCompanyCalIds: (companyId: number): string =>
      `/api/ecuProfileSharing/shareGroups/byme/${companyId}?sortBy=calid&sortDir=asc&skip=0&take=100`,
    /**
     * Рейт-теги и uses записи Cal ID техника.
     * @param companyId Компания техника.
     * @param share Запись Cal ID шары.
     * @returns Путь API.
     */
    buildCalIdGroups: (companyId: number, share: { id: number; type: number }): string =>
      `/api/ecuProfileSharing/shareGroups/byme/${companyId}/calId?id=${share.id}&type=${share.type}`,
    /**
     * Отмена шары профиля технику ("Stop sharing").
     * @param id Идентификатор профиля.
     * @returns Путь API.
     */
    buildProfileShares: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
  },
  /** Ожидание ответов стенда: копирование, публикация и шары бывают дольше минуты. */
  responseTimeoutMs: 120_000,
  testTimeoutMs: 600_000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    modalOpened:
      '1.1 Открывается модальное окно "Add uses" с полями "Uses left", "Uses to add", "Total uses" и кнопкой "Submit".',
    usesLeft: '1.2 "Uses left" недоступно для редактирования и содержит 2.',
  },
};

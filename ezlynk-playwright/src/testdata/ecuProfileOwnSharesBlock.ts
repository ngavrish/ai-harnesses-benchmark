import { createRunEmail, createRunName } from './runData.js';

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

const CASE_ID = 'AA-900358-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const PUBLIC_FOLDER = `/wp/ecuProfile/list/public/${CAL_ID}`;

/** Данные кейса AA-900358-001: блок шар собственного профиля на вкладке "TECH-TO-TECH SHARING". */
export const ECU_PROFILE_OWN_SHARES_BLOCK = {
  caseId: CASE_ID,
  /**
   * Описание рейт-тега "Rate A" и uses техника B по рейт-тегу "Rate A" общие для аккаунтов:
   * тест восстанавливает их в Cleanup и идёт отдельно.
   */
  title: 'Блок собственного профиля показывает shares и управление uses каждого техника @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профиль "AAT-REAL ECMTCM public" — общие данные стенда: кейс идёт на собственной ' +
          'public-копии с меткой прогона. Второй получатель регистрируется в каждом прогоне на ' +
          'адресе ящика IMAP с меткой прогона и именем "AA-900358 tech <метка прогона>".',
      },
    ],
  },
  readEnv: readRequiredEnv,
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
  /**
   * Email второго получателя: {{MAIL_LOCAL}}+aa900358-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
   * Повтор входит в адрес: иначе повторы одного воркера получат один аккаунт с накопленными uses.
   * @param repeat — Номер повтора теста.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес второго получателя.
   */
  buildRecipientEmail(repeat: number, attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900358-r${repeat}${suffix}`);
  },
  /** Данные страницы "Fill in to complete the registration" второго получателя. */
  recipientForm: { name: createRunName('AA-900358 tech'), phone: '+12025550158' },
  calId: CAL_ID,
  /** Общий профиль стенда: только источник копии, сам не меняется. */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Собственная public-копия кейса; стартовая страница — её вкладка "TECH-TO-TECH SHARING". */
  profileName: createRunName('AA-900358-001 shares'),
  techBName: 'AAT-ECU Tech B',
  rateTag: 'Rate A',
  rateDescription: 'AA-900358 description',
  techBUses: 3,
  recipientUses: 5,
  texts: {
    addUses: 'Add uses',
    unshare: 'Unshare',
    stopSharing: 'Stop sharing',
    delete: 'Delete',
    submit: 'Submit',
    save: 'Save',
    next: 'Next',
    share: 'Share with technician',
    emailPlaceholder: 'Enter technician email',
    stopSharingTitle: 'STOP SHARING ECU PROFILE',
  },
  /** Заголовок блока шар: "This profile is in N shares:". */
  headerPattern: /This profile is in (\d+) shares/,
  /**
   * Текст "Y uses left" плашки техника.
   * @param uses Остаток uses.
   * @returns Регулярное выражение текста ячейки.
   */
  buildUsesLeftText: (uses: number): RegExp => new RegExp(`^\\s*${uses}\\s+uses left\\s*$`),
  shareMailSubject: 'ECU Profiles were shared with you',
  routes: {
    publicFolder: PUBLIC_FOLDER,
    /**
     * Вкладка "INFO" public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildInfo: (id: number): string => `${PUBLIC_FOLDER}/profile/${id}/info`,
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
    rates: '/api/ecuProfileRates',
    rateDescription: /^\/api\/ecuProfileRates\/\d+$/,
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
  /** Регистрация второго получателя, копия, две шары, проверки и Cleanup. */
  testTimeoutMs: 900_000,
  /** Письма о шаре ищутся с запасом до начала теста (часы стенда и ящика расходятся). */
  mailLookbackMs: 600_000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    header:
      '1.1 Заголовок блока содержит "This profile is in 2 shares", где 2 равно числу получателей профиля.',
    plates:
      '1.2 Отображаются плашка рейт-тега "Rate A", описание рейт-тега "AA-900358 description" и по одной плашке для каждого техника-получателя: "AAT-ECU Tech B" и "AA-900358 tech".',
    plateContent:
      '1.3 Каждая плашка содержит название компании, "Y uses left" ("3 uses left" у "AAT-ECU Tech B", "5 uses left" у "AA-900358 tech") и ссылку "Add uses".',
  },
};

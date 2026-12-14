import { createRunEmail, createRunName, isRunName } from './runData.js';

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

const CASE_ID = 'AA-900492-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка кейса в именах сущностей, созданных тестом. */
const CASE_MARK = 'AA-900492';

/**
 * Данные кейса AA-900492-001: профили из корня и подпапки владельца, расшаренные через "NEW SHARE",
 * появляются у получателя в корневой Public-папке без папок.
 */
export const SHARE_ROOT_FLATTENING = {
  caseId: CASE_ID,
  calId: CAL_ID,
  title: 'Расшаренные профили из корня и подпапки появляются у получателя в корне без папок',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому получатель регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900492[-N]-<метка прогона>.',
      },
      {
        type: 'prep-substitution',
        description:
          'На стенде "AAT-REAL Folder with content" вложена в "AAT-REAL Target folder" и содержит ещё ' +
          '"AAT-REAL Nested folder", а общие профили нельзя перешаривать, поэтому подготовка создаёт ' +
          'public-копию "AAT-REAL ECMTCM public" в корне Cal ID и свою папку "AAT-REAL Folder with content ' +
          'AA-900492 <метка прогона>" с единственной public-копией "AAT-REAL pub 5" под именем ' +
          '"AAT-REAL pub 3 AA-900492 <метка прогона>".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email получателя: {{MAIL_LOCAL}}+aa900492[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес получателя.
   */
  buildRecipientEmail(attempt: number): string {
    return createRunEmail(attempt > 1 ? `aa900492-${attempt}` : 'aa900492');
  },
  /** Данные страницы "Fill in to complete the registration" получателя. */
  recipientForm: { name: 'AA-900492 tech', phone: '+12025550492' },
  /** Исходные public-профили стенда, с которых делаются копии (сами не меняются). */
  sources: { root: 'AAT-REAL ECMTCM public', nested: 'AAT-REAL pub 5' },
  /** Имя public-копии "AAT-REAL ECMTCM public" в корне Cal ID (профиль корня кейса). */
  rootProfileName: createRunName(`AAT-REAL ECMTCM public ${CASE_MARK}`),
  /** Имя папки кейса в корне Cal ID (замена "AAT-REAL Folder with content"). */
  folderName: createRunName(`AAT-REAL Folder with content ${CASE_MARK}`),
  /** Начало имени папки владельца из кейса: у получателя таких папок быть не должно. */
  folderNameBase: 'AAT-REAL Folder with content',
  /** Имя public-копии "AAT-REAL pub 5" в папке кейса (замена "AAT-REAL pub 3"). */
  nestedProfileName: createRunName(`AAT-REAL pub 3 ${CASE_MARK}`),
  /**
   * Проверяет, что сущность создана этим кейсом в текущем прогоне (для Cleanup).
   * @param name — Имя профиля или папки на стенде.
   * @returns true для своих сущностей.
   */
  isCaseName(name: string): boolean {
    return name.includes(CASE_MARK) && isRunName(name);
  },
  /**
   * Формирует путь API полного списка корня Cal ID (таблица грузит по 15 строк).
   * @param folder — Вкладка раздела ECU Profiles.
   * @returns Путь с параметрами UI и take=200.
   */
  buildFullListPath(folder: 'public' | 'draft'): string {
    return `/api/ECUProfile/list/${folder}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0`;
  },
  routes: {
    /**
     * Формирует путь вкладки "INFO" профиля корня Cal ID.
     * @param folder — Вкладка раздела ECU Profiles.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (folder: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
  },
  deleteOption: 'Delete',
  /** Ожидаемое число профилей в шаре: копия корня и копия в папке кейса. */
  expectedProfileCount: 2,
  /** Шаг прокрутки таблицы корня, подгружающей следующие 15 строк. */
  scrollStepPx: 2000,
  /** Время ожидания подгрузки строки таблицы прокруткой. */
  rowScrollTimeoutMs: 90_000,
  /** Таймаут теста с учётом регистрации получателя, двух копий с публикацией и Cleanup. */
  testTimeoutMs: 1_500_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Share with technician".',
    wizard: '2.1 Открывается визард "NEW SHARE".',
    email: '3.1 Поле содержит Email получателя, а кнопка "Next" активна.',
    calIdStep: '4.1 Открывается шаг "2. CHOOSE CAL ID".',
    profilesStep:
      '5.1 Открывается шаг "3. SELECT PROFILES"; профиль "AAT-REAL ECMTCM public" выбран по умолчанию.',
    folderChecked: '6.1 Чекбокс профиля "AAT-REAL pub 3" включается вместе с чекбоксом папки.',
    usesStep:
      '7.1 Открывается шаг "4. ADD USES"; счётчик рейт-тегов учитывает оба выбранных профиля.',
    shared: '8.1 Визард закрывается и отображается уведомление о создании шары.',
    recipientRoot:
      '9.1 Профили "AAT-REAL ECMTCM public" и "AAT-REAL pub 3" отображаются в корневой Public-папке получателя независимо от исходного расположения у владельца; папка "AAT-REAL Folder with content" у получателя не создаётся.',
  },
};

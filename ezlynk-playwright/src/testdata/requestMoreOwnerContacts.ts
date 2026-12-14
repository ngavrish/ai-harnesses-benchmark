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

const CASE_ID = 'AA-900357-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900357-001: "Request more" показывает контактные данные владельца профиля. */
export const REQUEST_MORE_OWNER_CONTACTS = {
  caseId: CASE_ID,
  /** Телефон общего техника B меняется на время теста и возвращается в Cleanup, поэтому кейс идёт последовательно. */
  title: '"Request more" показывает контактные данные владельца профиля @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'customer-decision',
        description:
          'Решение заказчика 07.12.2026: верно поведение стенда — поле телефона окна "REQUEST MORE" ' +
          'подписано "Contact phone" (в кейсе "Phone").',
      },
      {
        type: 'prep-substitution',
        description:
          'У общего техника B "Contact phone" на стенде пуст, поэтому Preconditions задают телефон через ' +
          '"Edit information", а Cleanup возвращает пустое значение (@serial). Письма стенда на MAIL_DOMAIN ' +
          'не приходят в ящик IMAP, поэтому владелец без телефона регистрируется на адресе MAIL_IMAP_USER ' +
          'с меткой +aa900357-<метка прогона>; профиль владельца — "AA-900357 profile <метка прогона>".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  calId: CAL_ID,
  /** Профиль техника B, расшаренный технику A. */
  phoneOwnerProfile: 'AAT-REAL B rated',
  /** Профиль-источник ECM-файла F1112C67E.bin. */
  sourceProfile: 'AAT-REAL ECMTCM 1',
  ecmFileName: 'F1112C67E.bin',
  /**
   * Email владельца без телефона: {{MAIL_LOCAL}}+aa900357-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес владельца.
   */
  buildOwnerEmail(attempt: number): string {
    return createRunEmail(attempt > 1 ? `aa900357-${attempt}` : 'aa900357');
  },
  /** Страница "Fill in to complete the registration": "Contact phone" остаётся пустым. */
  ownerForm: { name: 'AA-900357 tech', phone: '' },
  /** Имя профиля владельца без телефона с меткой прогона. */
  get ownerProfileName(): string {
    return createRunName('AA-900357 profile');
  },
  uses: 5,
  /** Телефон, который Preconditions задают технику B, если "Contact phone" пуст (страна +1 по умолчанию). */
  phoneOwnerPhoneDigits: '2025550357',
  /** Значение пустого поля в OVERVIEW и в окне. */
  emptyValue: '—',
  labels: {
    name: 'Name displayed',
    phone: 'Contact phone',
    supportEmail: 'Send replies to',
    email: 'Email',
  },
  texts: {
    sharingTab: /^\s*tech-to-tech sharing \(0\)\s*$/i,
    requestMore: /^\s*Request more\s*$/i,
    windowTitle: /^\s*REQUEST MORE\s*$/i,
    editInformation: 'Edit information',
    newShare: 'New share',
    createProfile: 'Create ECU Profile',
    deleteOption: 'Delete',
    deleteModalTitle: /^\s*Delete 1 item\s*$/i,
    ecmUploadBlock: /^\s*ECM binary file\s*$/i,
    ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
    oemNo: /^\s*No\s*$/,
    stepTitles: {
      review: /^\s*1\. Review applicable vehicles\s*$/i,
      name: /^\s*2\. Enter ecu profile name\s*$/i,
      upload: /^\s*3\. Upload binary files\s*$/i,
      configuration: /^\s*4\. Select configuration\s*$/i,
      details: /^\s*5\. Add details\s*$/i,
      createAs: /^\s*6\. Create as\s*$/i,
    },
  },
  routes: {
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Маршрут вкладки "TECH-TO-TECH SHARING" профиля папки Cal ID.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildSharing: (id: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/sharing`,
    /**
     * Маршрут вкладки "BINARIES & CONFIGURATIONS" профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildFiles: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/files`,
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
    customers: '/wp/customers',
    onboarding: '/wp/onboarding',
  },
  api: {
    /** Полный список профилей корневой папки Cal ID с параметрами UI. */
    list: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
    listPath: `/api/ECUProfile/list/public/${CAL_ID}`,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    saveSettings: '/api/company/technicianAppInformation',
  },
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button: клик раньше 300 мс после отрисовки теряется (с запасом). */
  buttonClickDelayMs: 500,
  /** Скачивание, проверка файла, создание и удаление профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150_000,
  /** Сколько ждать появления расшаренного профиля в списке техника A. */
  sharedProfileWaitMs: 120_000,
  /** Таймаут теста: регистрация владельца по письму, создание профиля, шара и три сессии. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    windowOpened:
      '1.1 Открывается модальное окно "REQUEST MORE" с аватаркой или плейсхолдером, названием компании и полями "Phone" ("Contact phone" на стенде) и "Email".',
    phoneOwnerValues: '1.2 Поля содержат телефон и Email техника B, записанные перед шагом 1.',
    phonelessOwner:
      '3.1 В поле "Phone" ("Contact phone" на стенде) отображается символ "—", а "Email" содержит Email владельца {{MAIL_LOCAL}}+aa900357@{{MAIL_DOMAIN}}.',
  },
};

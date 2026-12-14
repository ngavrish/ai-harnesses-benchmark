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

const CASE_ID = 'AA-901142-001';

/** Данные кейса AA-901142-001: смена статуса пользователя применяется ко всем его аккаунтам. */
export const USER_STATUS_ALL_ACCOUNTS = {
  caseId: CASE_ID,
  title: 'Смена статуса применяется ко всем аккаунтам выбранного пользователя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому пользователь кейса регистрируется на ' +
          'домене MAIL_IMAP_USER с меткой +aa901142-r<повтор>t<попытка>-<метка прогона>; "Name displayed" — ' +
          '"AA-901142 tech <метка прогона>".',
      },
      {
        type: 'customer-decision',
        description:
          '07.12.2026: верно поведение стенда. Статус на стенде один — у пользователя (список "Status" карточки); ' +
          'гостевой аккаунт флит-менеджера отдельным блоком в карточке не выводится. Статус всех аккаунтов ' +
          'проверяется по списку "Status" повторно открытой карточки (с блоком аккаунта техника) и по входу ' +
          'логина, через который открываются аккаунт техника и аккаунт флит-менеджера.',
      },
    ],
  },
  /** Адрес стенда, пароль пользователя кейса и администратор — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
      adminEmail: readRequiredEnv('ADMIN_EMAIL'),
      adminPassword: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /**
   * Строит Email пользователя кейса: метка кейса, номер повтора и попытки, метка прогона.
   * @param repeat — Номер повтора теста (--repeat-each).
   * @param retry — Номер попытки теста.
   * @returns Адрес на домене ящика IMAP.
   */
  buildEmail(repeat: number, retry: number): string {
    return createRunEmail(`aa901142-r${repeat}t${retry}`);
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return { name: createRunName('AA-901142 tech'), phone: '+12025551142' };
  },
  texts: {
    active: 'Active',
    notActive: 'Not active',
    activeStatus: /^\s*Active\s*$/,
    notActiveStatus: /^\s*Not active\s*$/,
    statusLabel: /^\s*Status\s*$/,
    technicianAccount: /^\s*Technician\s*$/,
    logIn: 'Log in',
  },
  routes: {
    login: '/account/login',
    portal: '/wp/',
    search: '/wp/search',
  },
  api: {
    /** Сохранение статуса: PUT /api/admin/user/{id}/disabled с телом {"value": true|false}. */
    statusSave: /\/api\/admin\/user\/[^/]+\/disabled$/,
    info: '/api/web-application/operation/info',
  },
  /** Ответ POST /api/account/login для логина в статусе "Not active". */
  loginNotActiveCode: '401.0.5',
  loginOk: 'ok',
  roles: {
    technician: /^technician$/,
    fleetManager: /^eldFleetManager/,
  },
  /** Клик app-button раньше 300 мс после загрузки теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60_000,
  pageRetryTimeoutMs: 150_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    notActive: '2.1 Во всех аккаунтах выбранного пользователя отображается статус "Not active".',
    active: '4.1 Во всех аккаунтах выбранного пользователя отображается статус "Active".',
  },
};

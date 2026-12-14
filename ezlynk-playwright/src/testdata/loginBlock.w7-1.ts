import { createRunEmail, createRunName, readRunTag } from './runData.w5.js';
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

const CASE_ID = 'AA-900023-001';

/** Данные кейса AA-900023-001: блокировка логина после десяти неверных паролей. */
export const LOGIN_BLOCK = {
  caseId: CASE_ID,
  title:
    'Десять неверных паролей блокируют логин на 24 часа, запускают повторяемые уведомления и не влияют на другие логины',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900023[-rN][-N]-<метка прогона>; "Name displayed" — "AA-900023 tech <метка прогона>". ' +
          'Отдельного ящика администратора в .env нет: письма администратору ищутся в ящике MAIL_IMAP_USER по точной теме.',
      },
    ],
  },
  /** Адрес стенда, пароли кейса и другой логин (TECH_A) — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
      otherEmail: readRequiredEnv('TECH_A_EMAIL'),
      otherPassword: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Администратор стенда: статус пользователя виден в глобальном поиске админки. */
  get admin() {
    return {
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Почтовый ящик стенда (IMAP); письма стенда приходят на домен логина IMAP. */
  get mailbox() {
    const user = readRequiredEnv('MAIL_IMAP_USER');
    return {
      host: readRequiredEnv('MAIL_IMAP_HOST'),
      user,
      password: readRequiredEnv('MAIL_IMAP_PASSWORD'),
      local: readRequiredEnv('MAIL_LOCAL'),
      domain: user.slice(user.indexOf('@') + 1),
    };
  },
  /** Метка прогона в адресе и имени, чтобы параллельные варианты не делили аккаунт. */
  variant: readRunTag(),
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return {
      name: `AA-900023 tech ${this.variant}`,
      phone: '+12025550123',
    };
  },
  /** Метка адреса кейса: +aa900023, при недоступности адреса +aa900023-2, -3 и далее. */
  emailTag: 'aa900023',
  maxEmailSuffix: 20,
  wrongPassword: 'Wrong900023!',
  failedAttempts: 10,
  loginHeader: /^\s*LOG IN TO EZ LYNK\s*$/i,
  lockedHeader: /^\s*Your login is temporarily blocked\s*$/i,
  errorTip: 'Please check your email address and password',
  blockedStatus: /^\s*Blocked\s*$/i,
  accessNow: 'Access now',
  submit: 'Submit',
  fleetManager: 'Fleet Manager',
  logOutButton: 'Log out',
  mail: {
    confirmSubject: 'Confirm your EZ LYNK login',
    confirmButton: 'Confirm login',
    userSubject: 'Your login is temporarily blocked',
    adminSubjectSuffix: ' login is temporarily blocked',
    unblockButton: 'Unblock login',
  },
  routes: {
    login: '/account/login',
    locked: /\/account\/locked/,
    onboarding: /\/wp\/onboarding/,
    portal: '/wp/',
    customers: '/wp/customers',
    technicianCreate: '/wp/technician/create',
    adminSearch: '/wp/search',
  },
  api: {
    login: '/api/account/login',
    signUp: '/api/account/signUp',
    info: '/api/web-application/operation/info',
    confirmTechnician: '/api/web-application/operation/confirm-technician',
  },
  /** Коды ответа POST /api/account/login. */
  loginErrors: {
    unknown: '401.0.10',
    unconfirmed: '401.0.6',
    locked: '401.0.4',
  },
  roles: {
    technician: 'technician',
    fleetManager: /^eldFleetManager/,
  },
  /** Клик app-button раньше 300 мс после загрузки или прошлого клика теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60000,
  /** Сколько раз обновить страницу, чтобы прочитать ответ operation/info, если приложение ушло со страницы. */
  infoReadAttempts: 3,
  mailWaitMs: 180000,
  mailPollIntervalMs: 10000,
  /** Письма ищутся начиная с суток до подготовки (критерий IMAP SINCE — по дате). */
  mailLookbackMs: 24 * 60 * 60 * 1000,
  roleWaitMs: 30000,
  unblockWaitMs: 30000,
  cleanupTimeoutMs: 90000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    errorIcon: '3.1 В поле "Email" отображается круглая иконка (!).',
    errorTip: '4.1 Отображается тултип "Please check your email address and password".',
    lockedPage: '5.1 Открывается страница "Your login is temporarily blocked".',
    blockedStatus:
      '5.2 Статус тестового пользователя изменяется с "Active" на "Blocked" на 24 часа.',
    noSession:
      '5.3 Аутентифицированная сессия не создаётся ни для одного аккаунта, привязанного к тому же логину.',
    userMail: '6.1 Пользователю доставлено письмо "Your login is temporarily blocked".',
    unblockButton: '6.2 В письме пользователю отображается кнопка "Unblock login".',
    adminMail:
      '7.1 Администратору доставлено письмо, тема которого состоит из фактического Email тестового пользователя и текста " login is temporarily blocked".',
    wrongPasswordBlocked:
      '11.1 Снова открывается страница "Your login is temporarily blocked"; статус остаётся "Blocked" и аутентифицированная сессия не создаётся.',
    rightPasswordBlocked:
      '15.1 Снова открывается страница "Your login is temporarily blocked"; статус остаётся "Blocked" и аутентифицированная сессия не создаётся.',
    repeatedUserMails:
      '16.1 После каждой попытки заблокированного пользователя доставляется новое письмо "Your login is temporarily blocked" с кнопкой "Unblock login".',
    repeatedAdminMails:
      '17.1 После каждой попытки заблокированного пользователя доставляется новое письмо администратору с темой из фактического Email пользователя и текста " login is temporarily blocked".',
    linkedAccountBlocked:
      '21.1 Открывается страница "Your login is temporarily blocked", и аутентифицированная сессия для другого привязанного аккаунта не создаётся.',
    otherLoginAllowed:
      '25.1 Авторизация выполняется успешно: страница "Your login is temporarily blocked" не отображается, открывается страница выбора портала.',
  },
};

/** Дополнительные данные сценария AA-900023-001 (адрес и имя прогона, повторные письма, другой логин). */
export const LOGIN_BLOCK_RUN = {
  /**
   * Строит Email кейса на ящике IMAP: метка aa900023, номер повтора (--repeat-each) и запасной суффикс.
   * @param repeat — Номер повтора теста (0 — первый прогон).
   * @param attempt — Номер адреса, начиная с 1.
   * @returns Адрес пользователя кейса.
   */
  buildEmail(repeat: number, attempt: number): string {
    const repeatTag = repeat > 0 ? `-r${repeat}` : '';
    const attemptTag = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900023${repeatTag}${attemptTag}`);
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return { name: createRunName('AA-900023 tech'), phone: '+12025550123' };
  },
  /** Попытки заблокированного логина между шагами 7 и 16 (шаги 11 и 15). */
  blockedAttemptsBeforeRecheck: 2,
  /** Блок страницы выбора портала и кнопка выхода на нём. */
  modeSelector: 'app-mode-selector',
  chooserLogOut: 'Log out',
};

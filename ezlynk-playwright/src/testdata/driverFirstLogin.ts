const CASE_ID = 'AA-900050-005';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email драйвера кейса {{MAIL_LOCAL}}+aa900050-driver@{{MAIL_DOMAIN}} из плейсхолдеров окружения.
 * Аккаунт драйвера тест не создаёт: он подготовлен по заявке PREP-NEW-900050-005 в мобильном приложении.
 * @returns Адрес драйвера кейса.
 */
function buildDriverEmail(): string {
  return `${readEnv('MAIL_LOCAL')}+aa900050-driver@${readEnv('MAIL_DOMAIN')}`;
}

/** Данные кейса AA-900050-005: первый вход драйвера из мобильного приложения открывает выбор портала. */
export const DRIVER_FIRST_LOGIN = {
  caseId: CASE_ID,
  title:
    'Первый вход в AA web драйвера, зарегистрированного в мобильном приложении, открывает страницу выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-request',
        description:
          'PREP-NEW-900050-005: аккаунт драйвера создаётся только в мобильном приложении EZ LYNK ELD; ' +
          'в вебе "Invite driver" создаёт лишь приглашение со статусом Pending.',
      },
    ],
  },
  readEnv,
  buildDriverEmail,
  /** Таймаут теста: вход, загрузка страницы выбора портала и выход. */
  testTimeoutMs: 180_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button после загрузки документа: более ранний клик теряется. */
  buttonClickDelayMs: 300,
  routes: {
    login: '/account/login',
    portal: '/wp/',
  },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  loginCodes: {
    ok: 'OK',
    /** Логин не зарегистрирован: аккаунт драйвера из заявки не подготовлен. */
    unknown: '401.0.10',
  },
  texts: {
    loginHeader: /log in to ez lynk/i,
    logIn: 'Log in',
    logOut: 'Log out',
    accessNow: /^\s*Access now\s*$/,
    /** Заголовки блоков; верхний регистр задан стилями, textContent хранит исходный регистр. */
    technician: /^\s*technician\s*$/i,
    fleetManager: /^\s*fleet manager\s*$/i,
  },
  /** Адрес страницы выбора портала. */
  onboardingUrl: /\/wp\/onboarding(\?|$)/,
  onboardingTitle: 'Select Portal - EZ LYNK',
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    chooser: '3.1 Открывается страница выбора портала.',
    technician: '3.2 На странице отображается блок "TECHNICIAN" с кнопкой "Access now".',
    fleetManager: '3.3 На странице отображается блок "FLEET MANAGER" с кнопкой "Access now".',
  },
};

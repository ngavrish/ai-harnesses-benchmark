const CASE_ID = 'AA-900050-004';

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
 * Строит Email кастомера кейса {{MAIL_LOCAL}}+aa900050-cust@{{MAIL_DOMAIN}} из плейсхолдеров окружения.
 * Аккаунт кастомера тест не создаёт: он подготовлен по заявке PREP-NEW-900050-004 в мобильном приложении.
 * @returns Адрес кастомера кейса.
 */
function buildCustomerEmail(): string {
  return `${readEnv('MAIL_LOCAL')}+aa900050-cust@${readEnv('MAIL_DOMAIN')}`;
}

/** Данные кейса AA-900050-004: первый вход кастомера из мобильного приложения открывает выбор портала. */
export const CUSTOMER_FIRST_LOGIN = {
  caseId: CASE_ID,
  title:
    'Первый вход в AA web кастомера, зарегистрированного в мобильном приложении, открывает страницу выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-request',
        description:
          'PREP-NEW-900050-004: аккаунт кастомера создаётся только в мобильном приложении EZ LYNK; ' +
          'регистрация через "Create a login" создаёт обычного пользователя (данные кейса AA-900050-001).',
      },
    ],
  },
  readEnv,
  buildCustomerEmail,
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
    /** Логин не зарегистрирован: аккаунт кастомера из заявки не подготовлен. */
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

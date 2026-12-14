const CASE_ID = 'AA-900020-003';

/** Данные кейса AA-900020-003: повторный вход флит-менеджера открывает ранее выбранный портал и "Logs". */
export const FLEET_MANAGER_RELOGIN = {
  caseId: CASE_ID,
  title: 'Повторная авторизация флит-менеджера открывает ранее выбранный портал и страницу "Logs"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Гостевой флит-менеджер не удаляется, поэтому вместо {{MAIL_LOCAL}}+aa900020-fm@{{MAIL_DOMAIN}} ' +
          'каждый прогон регистрирует и подтверждает в отдельном контексте браузера новый адрес ' +
          '{{MAIL_LOCAL}}+aa900020-fm[-N]-<метка прогона> на домене ящика IMAP (createRunEmail); затем ' +
          'в браузере теста выполняет вход, "Access now" в FLEET MANAGER и выход через меню пользователя.',
      },
    ],
  },
  /**
   * Пароль флит-менеджера ({{TEST_PASSWORD}}) — только из окружения.
   * @returns Значение TEST_PASSWORD.
   */
  get password(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Метка кейса в Email флит-менеджера. */
  emailTag: 'aa900020-fm',
  loginHeader: 'LOG IN TO EZ LYNK',
  routes: {
    /** Путь портала после входа: и онбординг (/wp/onboarding), и портал флит-менеджера (/eld/wp/logs). */
    portal: /\/wp\//,
    logs: /\/eld\/wp\/logs(\?|$)/,
  },
  /** Cookie истории входа, по которой стенд открывает ранее выбранный портал. */
  signHistoryCookie: 'SignHistory',
  /** Заголовок портала флит-менеджера (у гостя без имени: " FLEET MANAGER "). */
  fleetManagerPortalTitle: /^\s*fleet manager\b/i,
  logsPageTitle: /Logs/,
  activeLinkClass: /\bactive\b/,
  roles: {
    technician: /^technician/i,
  },
  /** Запрещённые пункты меню 9dot: создание аккаунта администратора или сотрудника поддержки. */
  forbiddenPortals: /admin|support/i,
  /** Иконка 9dot "в верхней правой части": правая половина окна и не ниже 100 px от верха. */
  topAreaMaxY: 100,
  /** Клик app-button раньше 300 мс после загрузки страницы теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60_000,
  /** Таймаут теста с регистрацией, письмом подтверждения, выбором портала и выходом. */
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    logs: '3.1 Открывается ранее выбранный портал флит-менеджера и страница "Logs".',
    nineDot: '3.2 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '4.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '4.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};

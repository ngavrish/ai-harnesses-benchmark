const CASE_ID = 'AA-900020-002';

/** Данные кейса AA-900020-002: выбор портала флит-менеджера драйвером создаёт гостевого флит-менеджера. */
export const GUEST_FLEET_MANAGER_PORTAL = {
  caseId: CASE_ID,
  title:
    'Выбор портала флит-менеджера драйвером без такого аккаунта создаёт гостевого флит-менеджера и открывает "Logs"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Гостевой флит-менеджер не удаляется, поэтому вместо {{MAIL_LOCAL}}+aa900020[-N]@{{MAIL_DOMAIN}} ' +
          'каждый прогон регистрирует и подтверждает в отдельном контексте браузера новый адрес ' +
          '{{MAIL_LOCAL}}+aa900020[-N]-<метка прогона> на домене ящика IMAP (createRunEmail). ' +
          'Авторизация драйвера в ELD выполняется только в мобильном приложении ELD и через веб недоступна; ' +
          'отсутствие аккаунта флит-менеджера до выбора портала проверяется по ролям пользователя.',
      },
    ],
  },
  /**
   * Пароль драйвера ({{TEST_PASSWORD}}) — только из окружения.
   * @returns Значение TEST_PASSWORD.
   */
  get password(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Метка кейса в Email драйвера. */
  emailTag: 'aa900020',
  loginHeader: 'LOG IN TO EZ LYNK',
  onboardingTitle: 'Select Portal - EZ LYNK',
  fleetManagerPortal: 'FLEET MANAGER',
  routes: {
    onboarding: /\/wp\/onboarding/,
    logs: /\/eld\/wp\/logs(\?|$)/,
    logsPath: '/eld/wp/logs',
  },
  texts: {
    technician: 'Technician',
  },
  /** Заголовок портала флит-менеджера (у гостя без имени: " FLEET MANAGER "). */
  fleetManagerPortalTitle: /^\s*fleet manager\b/i,
  logsPageTitle: /Logs/i,
  activeLinkClass: /\bactive\b/,
  roles: {
    /** Любой аккаунт флит-менеджера (eldFleetManager, eldFleetManagerGuest, ...). */
    anyFleetManager: /^eldFleetManager/,
    guestFleetManager: 'eldFleetManagerGuest',
    technician: /^technician/i,
  },
  /** Запрещённые пункты меню 9dot: создание аккаунта администратора или сотрудника поддержки. */
  forbiddenPortals: /admin|support/i,
  /** Иконка 9dot "в верхней правой части": правая половина окна и не ниже 100 px от верха. */
  topAreaMaxY: 100,
  pageTimeoutMs: 60_000,
  /** Таймаут теста с регистрацией, письмом подтверждения и созданием гостевого флит-менеджера. */
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    onboarding: '3.1 Открывается онбординг-страница выбора портала.',
    guestCreated: '4.1 Для драйвера автоматически создаётся гостевой аккаунт флит-менеджера.',
    logs: '4.2 Открывается портал флит-менеджера и страница "Logs".',
    nineDot: '4.3 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '5.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '5.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};

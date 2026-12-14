const CASE_ID = 'AA-900020-001';

/** Данные кейса AA-900020-001: выбор портала техника кастомером создаёт гостевого техника. */
export const GUEST_TECHNICIAN_PORTAL = {
  caseId: CASE_ID,
  title:
    'Выбор портала техника кастомером без аккаунта техника создаёт гостевого техника и открывает "Customers"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Гостевой техник не удаляется, поэтому вместо {{MAIL_LOCAL}}+aa900020-cust[-2]@{{MAIL_DOMAIN}} ' +
          'каждый прогон регистрирует и подтверждает в отдельном контексте браузера новый адрес ' +
          '{{MAIL_LOCAL}}+aa900020-cust[-N]-<метка прогона> на домене ящика IMAP (createRunEmail).',
      },
    ],
  },
  /**
   * Пароль кастомера ({{TEST_PASSWORD}}) — только из окружения.
   * @returns Значение TEST_PASSWORD.
   */
  get password(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Метка кейса в Email кастомера. */
  emailTag: 'aa900020-cust',
  loginHeader: 'LOG IN TO EZ LYNK',
  onboardingTitle: 'Select Portal - EZ LYNK',
  technicianPortal: 'TECHNICIAN',
  routes: {
    portal: '/wp/',
    onboarding: /\/wp\/onboarding/,
    customers: /\/wp\/customers(\?|$)/,
    customersPath: '/wp/customers',
    login: '/account/login',
    info: '/api/web-application/operation/info',
  },
  texts: {
    gotIt: 'Got it!',
    logOut: 'Log out',
    fleetManager: 'Fleet Manager',
  },
  /** Ссылки магазинов приложений онбординг-страницы: появляются после загрузки пользователя. */
  storeLinksSelector: 'app-mode-selector .mode-info a[href]',
  /** Заголовок портала техника (у гостя без имени: " TECHNICIAN "). */
  technicianPortalTitle: /^\s*technician\b/i,
  customersPageTitle: /Customers/i,
  activeLinkClass: /\bactive\b/,
  roles: {
    /** Любой аккаунт техника (technician, technicianGuest, ...). */
    anyTechnician: /^technician/i,
    guestTechnician: 'technicianGuest',
    fleetManager: /^eldFleetManager/,
  },
  /** Запрещённые пункты меню 9dot: создание аккаунта администратора или сотрудника поддержки. */
  forbiddenPortals: /admin|support/i,
  /** Иконка 9dot "в верхней правой части": правая половина окна и не ниже 100 px от верха. */
  topAreaMaxY: 100,
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60_000,
  /** Таймаут теста с регистрацией, письмом подтверждения и созданием гостевого техника. */
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    onboarding: '3.1 Открывается онбординг-страница выбора портала.',
    guestCreated: '4.1 Для кастомера автоматически создаётся гостевой аккаунт техника.',
    customers: '4.2 Открывается портал техника и страница "Customers".',
    nineDot: '4.3 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '5.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '5.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};

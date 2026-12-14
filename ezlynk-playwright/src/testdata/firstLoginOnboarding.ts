import { createRunEmail } from './runData.js';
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

const CASE_ID = 'AA-900013-001';

/** Данные кейса AA-900013-001: первая авторизация подтверждённого логина открывает выбор портала. */
export const FIRST_LOGIN_ONBOARDING = {
  caseId: CASE_ID,
  title:
    'Авторизация подтверждённого пользователя по Email впервые в браузере открывает онбординг-страницу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Вместо {{MAIL_LOCAL}}+aa900013@{{MAIL_DOMAIN}} каждый прогон регистрирует и подтверждает ' +
          'в отдельном контексте браузера новый адрес {{MAIL_LOCAL}}+aa900013-<метка прогона> на домене ' +
          'ящика IMAP: так логин гарантированно не авторизовывался в профиле браузера теста, а письма ' +
          'стенда доходят до ящика.',
      },
    ],
  },
  /** Адрес стенда и пароль тестового аккаунта — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /**
   * Email кейса: plus-адрес ящика IMAP с меткой кейса, номером попытки и меткой прогона.
   * Метка прогона одна на воркер, поэтому повторы теста (repeat-each, retry) различаются номером.
   * @param attempt Номер попытки теста в воркере (0 — без номера).
   * @param tag Метка кейса в адресе.
   * @returns Новый для каждой попытки адрес.
   */
  buildCaseEmail(attempt: number, tag = 'aa900013'): string {
    return createRunEmail(attempt > 0 ? `${tag}-${attempt}` : tag);
  },
  /** Код ответа POST /api/account/login для незарегистрированного адреса. */
  unregisteredLoginError: '401.0.10',
  loginHeader: 'LOG IN TO EZ LYNK',
  logInButton: 'Log in',
  logOutButton: 'Log out',
  accessNow: 'Access now',
  /** Блоки порталов онбординг-страницы, в которые можно войти. */
  portals: ['TECHNICIAN', 'FLEET MANAGER'],
  onboardingTitle: 'Select Portal - EZ LYNK',
  routes: {
    login: '/account/login',
    loginPattern: /\/account\/login/,
    onboarding: /\/wp\/onboarding/,
    portal: '/wp/',
  },
  /** Клик app-button раньше 300 мс после загрузки страницы теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60000,
  /** Таймаут теста с учётом регистрации и письма подтверждения. */
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    onboarding: '3.1 Открывается онбординг-страница выбора портала.',
  },
};

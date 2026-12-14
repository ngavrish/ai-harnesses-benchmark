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

const CASE_ID = 'AA-900013-002';

/**
 * Данные кейса AA-900013-002: вход неподтверждённого пользователя показывает в поле "Email"
 * иконку (!) с тултипом о подтверждении Email.
 */
export const UNCONFIRMED_LOGIN_TOOLTIP = {
  caseId: CASE_ID,
  title: 'Неподтверждённый пользователь получает тултип о подтверждении Email',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда и пароль тестового аккаунта — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /** Метка адреса кейса +aa900013-2; к ней добавляется метка прогона (createRunEmail). */
  emailTag: 'aa900013-2',
  loginPath: /\/account\/login(?:[?#].*)?$/,
  tooltip: 'Please confirm your email address using a link in the email from EZ LYNK',
  errorIconSource: /error-info-icon\.svg$/,
  checkEmailHeader: 'Please check your email',
  termsTitle: 'Please read and accept Terms of Use',
  privacyTitle: 'Please read and accept Privacy Policy',
  api: {
    login: '/api/account/login',
    signUp: '/api/account/signUp',
    operationInfo: '/api/web-application/operation/info',
  },
  /** Код ответа POST /api/account/login для неподтверждённого аккаунта. */
  unconfirmedLoginError: '401.0.6',
  /** Результат входа без ошибки. */
  loginOk: 'ok',
  /** HTTP-статусы: отказ во входе и запрос данных сессии без авторизации. */
  rejectedLoginStatus: 400,
  unauthorizedStatus: 401,
  pageTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    noSession: '3.1 Аутентифицированная сессия не создаётся.',
    icon: '3.2 В поле "Email" отображается круглая иконка (!).',
    tooltip:
      '4.1 Отображается тултип "Please confirm your email address using a link in the email from EZ LYNK".',
  },
};

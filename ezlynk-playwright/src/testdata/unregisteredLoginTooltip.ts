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

const CASE_ID = 'AA-900013-003';

/**
 * Данные кейса AA-900013-003: вход с незарегистрированным Email показывает в поле "Email"
 * иконку (!) с тултипом о проверке Email и пароля.
 */
export const UNREGISTERED_LOGIN_TOOLTIP = {
  caseId: CASE_ID,
  title: 'Незарегистрированный Email получает тултип о проверке Email и пароля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда — только из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /** Метка адреса кейса +aa900013-3; к ней добавляется метка прогона (createRunEmail). */
  emailTag: 'aa900013-3',
  /** Пароль из данных кейса (не плейсхолдер). */
  password: 'Aa900013-3!',
  loginPath: /\/account\/login(?:[?#].*)?$/,
  tooltip: 'Please check your email address and password',
  errorIconSource: /error-info-icon\.svg$/,
  api: {
    login: '/api/account/login',
    operationInfo: '/api/web-application/operation/info',
  },
  /** Код ответа POST /api/account/login для неверных Email и пароля. */
  wrongCredentialsError: '401.0.10',
  /** Результат входа без ошибки. */
  loginOk: 'ok',
  /** HTTP-статусы: отказ во входе и запрос данных сессии без авторизации. */
  rejectedLoginStatus: 400,
  unauthorizedStatus: 401,
  pageTimeoutMs: 60000,
  testTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    noSession: '3.1 Аутентифицированная сессия не создаётся.',
    icon: '3.2 В поле "Email" отображается круглая иконка (!).',
    tooltip: '4.1 Отображается тултип "Please check your email address and password".',
  },
};

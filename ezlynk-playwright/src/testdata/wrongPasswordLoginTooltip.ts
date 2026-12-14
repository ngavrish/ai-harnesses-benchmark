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

const CASE_ID = 'AA-900013-004';

/**
 * Данные кейса AA-900013-004: вход подтверждённого пользователя с неверным паролем показывает
 * в поле "Email" иконку (!) с тултипом о проверке Email и пароля.
 */
export const WRONG_PASSWORD_LOGIN_TOOLTIP = {
  caseId: CASE_ID,
  title: 'Неверный пароль подтверждённого пользователя получает тултип о проверке Email и пароля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Вместо {{MAIL_LOCAL}}+aa900013-4@{{MAIL_DOMAIN}} каждый прогон регистрирует и подтверждает ' +
          'в отдельном контексте браузера новый адрес +aa900013-4-<метка прогона> на домене ящика IMAP: ' +
          'стенд не даёт зарегистрировать логин повторно, а параллельные прогоны не делят логин.',
      },
    ],
  },
  /** Адрес стенда — только из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /** Верный пароль логина кейса (регистрация в Preconditions) — только из окружения. */
  get validPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Метка адреса кейса +aa900013-4; к ней добавляется метка прогона (createRunEmail). */
  emailTag: 'aa900013-4',
  /** Неверный пароль из данных кейса (не плейсхолдер). */
  wrongPassword: 'Wrong900013-4!',
  loginPath: /\/account\/login(?:[?#].*)?$/,
  tooltip: 'Please check your email address and password',
  errorIconSource: /error-info-icon\.svg$/,
  api: {
    login: '/api/account/login',
    operationInfo: '/api/web-application/operation/info',
  },
  /** Код ответа POST /api/account/login для неверных Email и пароля (и для свободного адреса). */
  wrongCredentialsError: '401.0.10',
  /**
   * Коды входа, при которых регистрацию и подтверждение логина можно повторить: 401.0.10 — адрес
   * свободен, 401.0.6 — зарегистрирован, но не подтверждён.
   */
  registrationRetryErrors: ['401.0.10', '401.0.6'],
  /** HTTP-статусы: отказ во входе и запрос данных сессии без авторизации. */
  rejectedLoginStatus: 400,
  unauthorizedStatus: 401,
  /** Статусы от 500 — временная недоступность стенда; запрос сессии переспрашивается до 30 с. */
  serverErrorStatus: 500,
  serverRecoveryMs: 30000,
  /** Клик app-button раньше 300 мс после загрузки страницы теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60000,
  /** Таймаут теста с учётом двух попыток регистрации и ожидания письма подтверждения. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    noSession: '3.1 Аутентифицированная сессия не создаётся.',
    icon: '3.2 В поле "Email" отображается круглая иконка (!).',
    tooltip: '4.1 Отображается тултип "Please check your email address and password".',
  },
};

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

const CASE_ID = 'AA-900006-003';

/**
 * Данные кейса AA-900006-003: регистрация с Email сотрудника поддержки стенда отклоняется,
 * в поле "Email" отображается иконка (!) с тултипом "This email is already taken".
 */
export const SUPPORT_EMAIL_TAKEN = {
  caseId: CASE_ID,
  title:
    'Email сотрудника поддержки отклоняется при регистрации с тултипом "This email is already taken"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Адрес стенда, Email сотрудника поддержки и пароли шагов 2 и 3 — только из окружения.
   * Шаг 2 вводит SUPPORT_PASSWORD в "Password", шаг 3 — TEST_PASSWORD в "Confirm password".
   */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
      confirmPassword: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  pageHeader: 'Create a login',
  termsTitle: 'Please read and accept Terms of Use',
  privacyTitle: 'Please read and accept Privacy Policy',
  tooltip: 'This email is already taken',
  errorIconSource: /error-info-icon\.svg$/,
  api: {
    signUp: '/api/account/signUp',
  },
  /** Отказ POST /api/account/signUp для занятого Email: HTTP-статус и код ошибки. */
  takenEmailStatus: 400,
  takenEmailError: '401.0.2',
  pageTimeoutMs: 60000,
  testTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "Create a login" отображаются поля "Email", "Password" и "Confirm password"; поле "Email" содержит Email сотрудника поддержки стенда.',
    terms: '4.1 Открывается полноэкранное модальное окно "Please read and accept Terms of Use".',
    privacy:
      '5.1 Открывается полноэкранное модальное окно "Please read and accept Privacy Policy".',
    icon: '6.1 В поле "Email" отображается круглая иконка (!).',
    tooltip: '7.1 Отображается тултип "This email is already taken".',
  },
};

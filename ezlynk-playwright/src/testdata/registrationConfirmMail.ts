import { readRunTag } from './runData.js';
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

const CASE_ID = 'AA-900002-001';

/** Данные кейса AA-900002-001: регистрация нового Email и письмо "Confirm your EZ LYNK login". */
export const REGISTRATION_CONFIRM_MAIL = {
  caseId: CASE_ID,
  title:
    'Регистрация с новым Email создаёт неподтверждённый аккаунт и отправляет письмо "Confirm your EZ LYNK login"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда и пароль кейса — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /** Почтовый ящик стенда (IMAP); письма стенда приходят на домен логина IMAP. */
  get mailbox() {
    const user = readRequiredEnv('MAIL_IMAP_USER');
    return {
      host: readRequiredEnv('MAIL_IMAP_HOST'),
      user,
      password: readRequiredEnv('MAIL_IMAP_PASSWORD'),
      local: readRequiredEnv('MAIL_LOCAL'),
      domain: user.slice(user.indexOf('@') + 1),
    };
  },
  /** Метка прогона в адресе, чтобы параллельные варианты не делили аккаунт. */
  variant: readRunTag(),
  /** Метка адреса кейса: +aa900002, при повторах +aa900002-2, -3 и далее. */
  emailTag: 'aa900002',
  maxEmailSuffix: 60,
  pageHeader: 'Create a login',
  termsTitle: 'Please read and accept Terms of Use',
  privacyTitle: 'Please read and accept Privacy Policy',
  checkEmailHeader: 'Please check your email',
  resendButton: 'Resend Link',
  mailSubject: 'Confirm your EZ LYNK login',
  confirmButton: 'Confirm login',
  api: {
    signUp: '/api/account/signUp',
  },
  /** Коды ответа POST /api/account/login: адрес не зарегистрирован / аккаунт не подтверждён. */
  loginErrors: {
    unknown: '401.0.10',
    unconfirmed: '401.0.6',
  },
  pageTimeoutMs: 60000,
  mailWaitMs: 180000,
  mailPollIntervalMs: 10000,
  /** Письма ищутся начиная с суток до регистрации (критерий IMAP SINCE — по дате). */
  mailLookbackMs: 24 * 60 * 60 * 1000,
  cleanupTimeoutMs: 90000,
  testTimeoutMs: 360000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "Create a login" отображаются поля "Email", "Password", "Confirm password" и кнопка "Proceed"; поле "Email" содержит введённое значение.',
    terms: '4.1 Открывается полноэкранное модальное окно "Please read and accept Terms of Use".',
    privacy:
      '5.1 Открывается полноэкранное модальное окно "Please read and accept Privacy Policy".',
    checkEmail: '6.1 Открывается страница "Please check your email".',
    resend: '6.2 На странице отображается кнопка "Resend Link".',
    unconfirmed:
      '6.3 Созданный аккаунт остаётся неподтверждённым до нажатия "Confirm login" в письме.',
    mail: '7.1 В указанный Email доставлено письмо "Confirm your EZ LYNK login".',
    confirmButton: '7.2 В письме отображается кнопка "Confirm login".',
  },
};

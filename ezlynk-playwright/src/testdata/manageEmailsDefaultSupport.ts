/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной окружения.
 * @returns Непустое значение переменной без пробелов по краям.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-901238-001';

/** Переменная окружения с адресом поддержки стенда по умолчанию. */
const DEFAULT_SENDER_ENV = 'STAND_DEFAULT_SENDER';

/**
 * Данные кейса AA-901238-001: на странице "Manage Emails" в строке "Support email" — адрес по умолчанию.
 * Кейс только читает данные стенда, ничего на стенде не создаёт и не меняет.
 */
export const MANAGE_EMAILS_DEFAULT_SUPPORT = {
  caseId: CASE_ID,
  title: 'Адрес поддержки по умолчанию на странице "Manage Emails"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Адрес поддержки по умолчанию ({{STAND_DEFAULT_SENDER}}). */
  get defaultSender(): string {
    return readRequiredEnv(DEFAULT_SENDER_ENV);
  },
  defaultSenderEnv: DEFAULT_SENDER_ENV,
  accountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  supportEmailTitle: 'Support email',
  routes: {
    portal: '/wp/',
    manageEmails: '/wp/administration/manageEmails',
  },
  api: {
    manageEmails: '/api/admin/manageEmails',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 120000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    supportEmail: '1.1 В строке "Support email" отображается {{STAND_DEFAULT_SENDER}}.',
  },
};

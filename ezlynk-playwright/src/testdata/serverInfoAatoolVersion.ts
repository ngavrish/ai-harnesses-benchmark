/**
 * Читает обязательную переменную окружения с данными стенда или кейса.
 * @param name — Имя переменной окружения.
 * @returns Непустое значение переменной без пробелов по краям.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-901250-001';

/** Переменная окружения с номером текущей версии AATool, подтверждённым ответственным (Ольга Нестерова). */
const CONFIRMED_VERSION_ENV = 'AATOOL_CURRENT_VERSION';

/**
 * Данные кейса AA-901250-001: в разделе "Server Information" строка "AATool v<N>" показывает текущую версию.
 * Кейс только читает данные стенда, ничего на стенде не создаёт и не меняет.
 */
export const SERVER_INFO_AATOOL_VERSION = {
  caseId: CASE_ID,
  title: 'В "Server Information" в строке "AATool v<N>" указана текущая версия',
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
  /**
   * Номер текущей версии AATool, записанный в Preconditions (подтверждает ответственный, на странице не берётся).
   * @returns Номер версии из цифр.
   */
  get confirmedVersion(): string {
    const value = readRequiredEnv(CONFIRMED_VERSION_ENV);
    if (!/^\d+$/.test(value)) {
      throw new Error(
        `Переменная окружения ${CONFIRMED_VERSION_ENV} должна содержать только цифры`,
      );
    }
    return value;
  },
  confirmedVersionEnv: CONFIRMED_VERSION_ENV,
  accountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  pageTitle: 'Server Information',
  /** Строка версии AATool: "AATool v<N>" (без строки "AATool Web app v…"). */
  aatoolLinePattern: /^AATool v\d/,
  routes: {
    portal: '/wp/',
    serverInformation: '/wp/administration/serverInformation',
  },
  api: {
    serverInfo: '/api/web-application/operation/server-info',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 120000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    aatoolVersion:
      '1.1 В строке "AATool v<N>" номер совпадает с записанным в Preconditions номером текущей версии.',
  },
};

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
   * Эталонная строка текущей версии AATool из данных кейса (решение заказчика 07.12.2026: эталон — номер на стенде,
   * сверка с ответственным не нужна; при обновлении стенда номер в кейсе обновляется).
   */
  expectedLine: 'AATool v1276',
  accountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  pageTitle: 'Server Information',
  /** Строка версии AATool: "AATool v<N>" (без строки "AATool Web app v…"). */
  aatoolLinePattern: /AATool v\d/,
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
    aatoolVersion: '1.1 На странице отображается строка "AATool v1276".',
  },
};

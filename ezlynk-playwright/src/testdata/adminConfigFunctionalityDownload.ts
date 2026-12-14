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

const CASE_ID = 'AA-901232-001';

/**
 * Данные кейса AA-901232-001: скачивание текущего файла "Admin-Configurable Functionality" нажатием на его имя.
 * Кейс только читает данные стенда, ничего на стенде не создаёт и не меняет.
 */
export const ADMIN_CONFIG_FUNCTIONALITY_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    'Скачивание текущего файла "Admin-Configurable Functionality" начинается и имя файла соответствует отображаемому',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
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
  accountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  pageTitle: 'Admin-Configurable Functionality',
  /** Подпись даты загрузки файла на странице: "Date uploaded: <дата>". */
  dateUploadedPattern: /^Date uploaded:\s*\S+/,
  routes: {
    portal: '/wp/',
    adminConfigFunctionality: '/wp/administration/AdminConfigurableFunctionality',
  },
  api: {
    fileInfo: '/api/admin/InAppPurchase/Config',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    downloadedName:
      '1.1 Начинается скачивание; имя скачанного файла совпадает с именем файла на странице (на странице имя выводится заглавными буквами только оформлением, регистр букв не сравнивается).',
  },
};

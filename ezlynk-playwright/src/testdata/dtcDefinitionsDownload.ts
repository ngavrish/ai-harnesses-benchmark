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

const CASE_ID = 'AA-901217-001';

/**
 * Данные кейса AA-901217-001: скачивание текущего файла "DTC Definitions" нажатием на его имя.
 * Кейс только читает данные стенда, ничего на стенде не создаёт и не меняет.
 */
export const DTC_DEFINITIONS_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    'Скачивание текущего файла "DTC Definitions" начинается и имя файла соответствует отображаемому',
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
  accountName: 'ADMIN_EMAIL',
  loginButtonText: 'Log in',
  pageTitle: 'DTC Definitions',
  /** Подпись версии файла на странице: "File version: <число>". */
  fileVersionPattern: /^File version:\s*\S+/,
  routes: {
    portal: '/wp/',
    dtcDefinitions: '/wp/administration/DTCDefinitions',
  },
  api: {
    fileInfo: '/api/admin/DTCDefinitions/fileinfo',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    downloadedName:
      '1.1 Начинается скачивание; имя скачанного файла совпадает с именем файла на странице (на странице имя выводится заглавными буквами только оформлением, регистр букв не сравнивается).',
  },
};

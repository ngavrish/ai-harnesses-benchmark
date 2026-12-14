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

const CASE_ID = 'AA-901225-001';

/**
 * Данные кейса AA-901225-001: скачивание текущего файла параметра "Perform file corrections" нажатием на его имя.
 * Кейс только читает данные стенда, ничего на стенде не создаёт и не меняет.
 */
export const FILE_CORRECTIONS_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    'Скачивание текущего файла параметра "Perform file corrections" начинается и имя файла соответствует отображаемому',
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
  pageTitle: 'ECU Profile Parameters',
  /** Заголовок блока в документе (заглавными буквами выводится оформлением). */
  blockHeader: /^\s*Perform file corrections parameter\s*$/i,
  blockName: 'PERFORM FILE CORRECTIONS PARAMETER',
  routes: {
    portal: '/wp/',
    fileCorrections: '/wp/administration/fileCorrections',
  },
  api: {
    fileInfo: '/api/admin/fileCorrections/file',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    downloadedName:
      '1.1 Начинается скачивание; имя скачанного файла совпадает с именем файла на странице (на странице имя выводится заглавными буквами только оформлением, регистр букв не сравнивается).',
  },
};

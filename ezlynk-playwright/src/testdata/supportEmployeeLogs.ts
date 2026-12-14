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

const CASE_ID = 'AA-901370-001';

/** Данные кейса AA-901370-001: сотрудник поддержки просматривает и скачивает "Mobile and AA Logs". */
export const SUPPORT_EMPLOYEE_LOGS = {
  caseId: CASE_ID,
  title: 'Эмплои администратора просматривает и скачивает "Mobile and AA Logs"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные сотрудника поддержки и адрес стенда читаются только из окружения. */
  get supportCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
      envName: 'SUPPORT_EMAIL',
    };
  },
  locators: {
    /** Ячейка "Log Date" строки (ячейки с pointer открывают боковую панель). */
    dateCell: 'app-table-body-cell',
    dateCellIndex: 1,
    emailCellIndex: 2,
    fileName: '.log-file-view',
    details: 'app-log-details',
    panelBody: 'app-panel-body',
    panelHeader: 'app-panel-header',
    pair: 'app-pair',
    pairKey: 'app-pair-key',
    pairContent: 'app-pair-content',
    panelText: 'app-panel-body-text',
  },
  /** Разделы боковой панели сведений о логе (в DOM — "User Info", верхний регистр задаёт CSS). */
  sections: ['USER INFO', 'APP INFO', 'SUBMISSION TYPE', 'REF # / NOTES'],
  refSection: 'REF # / NOTES',
  emailKey: 'Email',
  /** Номер лога — префикс имени файла до "_" ("685_allLogs …zip"). */
  refPattern: /^(\d+)_/,
  pageLoadTimeoutMs: 60000,
  testTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    details: '1.1 В боковой панели отображаются сведения о логе.',
    download:
      '2.1 Начинается скачивание; имя скачанного файла совпадает с именем выбранного файла из столбца "Log Files" (двоеточия во времени браузер может заменить на "_").',
  },
};

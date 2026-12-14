const CASE_ID = 'AA-901267-001';

/** Данные кейса AA-901267-001: файл не в формате .7z на вкладке "PUBLIC" раздела Cloud-Based Data. */
export const CLOUD_PIDS_EXTENSION_ERROR = {
  caseId: CASE_ID,
  title:
    'Загрузка файла не в формате .7z на вкладке "PUBLIC" показывает ошибку "Incorrect file extension. 7Z extension is required."',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    publicTab: '/wp/administration/cloudBasedPids/public',
  },
  /** API текущей публичной конфигурации: его ответ означает, что вкладка "PUBLIC" загружена. */
  publicConfigApiPath: '/api/admin/cloudPids/configuration/public',
  pageTimeoutMs: 60000,
  /** Тестовый файл кейса (не .7z); создаётся в памяти, на диск и на стенд не попадает. */
  testFile: {
    name: 'AA-901267.txt',
    mimeType: 'text/plain',
    content: 'AA-901267: test file, not a 7z archive.\n',
  },
  /** Ожидаемая ошибка по тексту кейса. */
  errorText: 'Incorrect file extension. 7Z extension is required.',
  expected:
    '1.1 В поле загрузки файла отображается ошибка "Incorrect file extension. 7Z extension is required.".',
};

const CASE_ID = 'AA-901278-002';

/** Данные кейса AA-901278-002: файл не в формате .7z в визарде создания Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_EXTENSION_ERROR = {
  caseId: CASE_ID,
  title: 'Визард создания Restricted-конфигурации отклоняет файл не в формате .7z',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  /** Предварительная загрузка архива из поля "CONFIGURATION FILE": для файла не .7z не отправляется. */
  preUploadApiPath: '/api/admin/cloudPids/configuration/archive/preUpload',
  pageTimeoutMs: 60000,
  /** Тестовый файл кейса (не .7z); создаётся в памяти и на стенд не загружается. */
  testFile: {
    name: 'AA-901278-002.txt',
    mimeType: 'text/plain',
    content: 'AA-901278-002: test file, not a 7z archive.\n',
  },
  texts: {
    cancel: /^\s*Cancel\s*$/u,
  },
  /** Класс непринятой формы первого окна после попытки продолжить. */
  invalidFormClass: /\bng-invalid\b/u,
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  expectedError:
    '1.1 В поле загрузки отображается "Incorrect file extension. 7Z extension is required.".',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

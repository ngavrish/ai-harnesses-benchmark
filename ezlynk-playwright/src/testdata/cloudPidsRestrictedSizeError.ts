const CASE_ID = 'AA-901278-003';

/** Данные кейса AA-901278-003: архив .7z больше 300 MB в визарде создания Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_SIZE_ERROR = {
  caseId: CASE_ID,
  title: 'Визард создания Restricted-конфигурации отклоняет архив .7z больше 300 MB',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Предварительная загрузка архива из поля "CONFIGURATION FILE": для архива больше 300 MB не отправляется. */
  preUploadApiPath: '/api/admin/cloudPids/configuration/archive/preUpload',
  pageTimeoutMs: 60000,
  /**
   * Тестовый архив кейса: файл размером 301 MB создаётся в папке результатов теста
   * (разреженный там, где ФС это поддерживает), на стенд не загружается и удаляется в Cleanup.
   */
  testFile: {
    name: 'AA-901278-003.7z',
    sizeBytes: 301 * 1024 * 1024,
  },
  /** Ожидаемая ошибка по тексту кейса. */
  errorText: 'File should be less than 300 MB',
  /** Класс непринятой формы первого окна после попытки продолжить. */
  invalidFormClass: /\bng-invalid\b/u,
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  expectedError: '1.1 В поле загрузки отображается "File should be less than 300 MB".',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

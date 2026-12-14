const CASE_ID = 'AA-901268-001';

/** Данные кейса AA-901268-001: архив .7z больше 300 MB на вкладке "PUBLIC" раздела Cloud-Based Data. */
export const CLOUD_PIDS_SIZE_ERROR = {
  caseId: CASE_ID,
  title: 'Загрузка файла больше 300 MB на вкладке "PUBLIC" показывает ошибку размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  pageTimeoutMs: 60000,
  /**
   * Тестовый архив кейса: файл размером 301 MB создаётся в папке результатов теста
   * (разреженный там, где ФС это поддерживает) и удаляется в Cleanup фикстуры.
   */
  testFile: {
    name: 'AA-901268.7z',
    sizeBytes: 301 * 1024 * 1024,
  },
  /** Ожидаемая ошибка по тексту кейса. */
  errorText: 'File should be less than 300 MB',
  expected: '1.1 В поле загрузки файла отображается ошибка "File should be less than 300 MB".',
};

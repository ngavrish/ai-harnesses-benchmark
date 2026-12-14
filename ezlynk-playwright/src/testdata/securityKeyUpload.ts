const CASE_ID = 'AA-901221-001';

/**
 * Данные кейса AA-901221-001: загрузка валидного файла конфигурации "Security Key" (копии текущего
 * файла) и отображение имени нового файла. Файл "Security Key" общий для стенда — тест помечен @serial,
 * исходный файл возвращается в Cleanup.
 */
export const SECURITY_KEY_UPLOAD = {
  caseId: CASE_ID,
  title:
    'Загрузка валидного файла конфигурации "Security Key" отображает на странице имя нового файла @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя копии файла из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901221-new',
  fileMimeType: 'text/xml',
  uploadPlaceholder: 'Drag and drop configuration file here or select a file',
  submitButtonText: 'Submit',
  api: {
    upload: '/api/admin/vehicle/vehicleSecurityKey',
  },
  uploadTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    newFileName:
      '2.1 Файл загружен: в качестве файла текущей конфигурации на странице отображается имя нового файла "AA-901221-new".',
  },
};

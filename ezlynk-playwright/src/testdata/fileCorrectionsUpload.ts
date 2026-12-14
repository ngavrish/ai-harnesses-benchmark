const CASE_ID = 'AA-901226-001';

/**
 * Данные кейса AA-901226-001: загрузка валидного файла (копии текущего) в блоке
 * "PERFORM FILE CORRECTIONS PARAMETER" и отображение имени нового файла. Файл общий для стенда — тест помечен
 * @serial, исходный файл возвращается в Cleanup.
 */
export const FILE_CORRECTIONS_UPLOAD = {
  caseId: CASE_ID,
  title:
    'Загрузка валидного файла в блоке "PERFORM FILE CORRECTIONS PARAMETER" отображает на странице имя нового файла @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя копии файла из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901226 corrections',
  fileMimeType: 'text/xml',
  submitButtonText: 'Submit',
  api: {
    upload: '/api/admin/fileCorrections',
  },
  uploadTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    newFileName:
      '2.1 Файл загружен: в блоке "PERFORM FILE CORRECTIONS PARAMETER" в качестве файла текущей конфигурации отображается имя нового файла "AA-901226 corrections".',
  },
};

const CASE_ID = 'AA-901235-001';

/**
 * Данные кейса AA-901235-001: загрузка нового валидного файла "DTC Definitions" с другой "File version"
 * и отображение имени и версии нового файла. Файл "DTC Definitions" общий для стенда — тест помечен
 * @serial, исходный файл возвращается в Cleanup.
 */
export const DTC_DEFINITIONS_UPLOAD = {
  caseId: CASE_ID,
  title:
    'После загрузки нового валидного файла "DTC Definitions" на странице отображаются имя нового файла и его версия @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя нового файла из кейса; к нему добавляется метка прогона и расширение. */
  newFileBaseName: 'AA-901235 DTC',
  newFileExtension: '.XML',
  fileMimeType: 'text/xml',
  /** Элемент версии в XML файла "DTC Definitions". */
  versionElement: /<version>\s*(\d+)\s*<\/version>/,
  /** Подпись версии на странице. */
  fileVersionLabel: 'File version:',
  uploadPlaceholder: 'Drag and drop configuration file here or select a file',
  submitButtonText: 'Submit',
  api: {
    upload: '/api/admin/DTCDefinitions',
  },
  uploadTimeoutMs: 120000,
  testTimeoutMs: 420000,
  /** Пункт Expected results кейса; номер пункта входит в названия шагов проверки. */
  expected: {
    newFileName: '2.1 На странице сразу отображается имя нового файла "AA-901235 DTC.XML".',
    newFileVersion: '2.1 На странице сразу отображаются имя нового файла и его "File version".',
  },
};

const CASE_ID = 'AA-901216-001';

/**
 * Данные кейса AA-901216-001: замена файла конфигурации шаринга и запрос параметров шаринга
 * для Cal ID после замены. Файл конфигурации общий для стенда — тест помечен @serial,
 * исходный файл возвращается в Cleanup.
 */
export const VEHICLE_SHARING_REPLACE = {
  caseId: CASE_ID,
  title:
    'После замены файла конфигурации запрос параметров шаринга возвращает параметры нового файла @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Имя новой копии файла из кейса; к нему добавляется метка прогона и расширение. */
  newFileBaseName: 'AA-901216-new',
  /** Имя исходного файла из кейса (локальное имя сохранённого оригинала). */
  originalFileBaseName: 'AA-901216-original',
  fileExtension: '.xml',
  fileMimeType: 'text/xml',
  /**
   * Изменяемое значение параметра шаринга "Speed Limiter" в блоке Cal ID: явное значение "Removed"
   * заменяется на "Removed <метка прогона>".
   */
  changedValue: 'Removed',
  submitButtonText: 'Submit',
  api: {
    upload: '/api/admin/vehicle/parameters',
  },
  uploadTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    paramsMatchUploaded:
      '3.1 Параметры, полученные в запросе, совпадают с параметрами для этого Cal ID в загруженном файле конфигурации.',
  },
};

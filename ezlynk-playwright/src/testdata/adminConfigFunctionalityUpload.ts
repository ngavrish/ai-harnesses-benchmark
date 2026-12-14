const CASE_ID = 'AA-901233-001';

/**
 * Данные кейса AA-901233-001: загрузка действительного файла "Admin-Configurable Functionality" (копии
 * текущего файла с другим именем) и отображение имени нового файла до и после обновления страницы.
 * Файл конфигурации общий для стенда — тест помечен @serial, исходный файл возвращается в Cleanup.
 */
export const ADMIN_CONFIG_FUNCTIONALITY_UPLOAD = {
  caseId: CASE_ID,
  title:
    'Загрузка действительного файла в "Admin-Configurable Functionality" показывает имя нового файла на странице @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя копии файла из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901233 config',
  originalFileBaseName: 'AA-901233-original',
  fileMimeType: 'text/xml',
  uploadPlaceholder: 'Drag and drop configuration file here',
  confirmButtonText: /^\s*Confirm\s*$/,
  submitButtonText: 'Submit',
  api: {
    upload: '/api/admin/InAppPurchase/UploadConfig',
  },
  uploadTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    accepted: '2.1 Файл принят без сообщения об ошибке.',
    newFileName: '2.1 На странице в качестве текущего файла отображается имя "AA-901233 config".',
    afterReload:
      '3.1 После обновления страницы в качестве текущего файла по-прежнему отображается имя "AA-901233 config".',
  },
};

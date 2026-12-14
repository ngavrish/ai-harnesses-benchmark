const CASE_ID = 'AA-900263-001';

/** Данные кейса AA-900263-001: "Open ECU Editor" открывает пустой ECU Editor в новой вкладке. */
export const ECU_PROFILE_OPEN_EDITOR = {
  caseId: CASE_ID,
  title: 'Кнопка "Open ECU Editor" открывает пустой ECU Editor в новой вкладке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Текст кнопки "Open ECU Editor" (в DOM " Open ECU Editor "). */
  buttonText: /^\s*Open ECU Editor\s*$/,
  /** Адрес страницы "ECU Profiles", с которой нажимается кнопка. */
  profilesUrl: /\/wp\/ecuProfile\/list\/public(\?|$)/,
  /** Адрес ECU Editor в новой вкладке. */
  editorUrl: /\/wp\/ecueditor(\?|$)/,
  /** Заголовок вкладки ECU Editor. */
  editorTitle: 'ECU Editor',
  /** Плейсхолдер пустого ECU Editor. */
  placeholder: /^\s*Upload a new ECU Profile or open an existing one in ECU Editor\s*$/,
  /** Ожидание новой вкладки после нажатия кнопки. */
  newTabTimeoutMs: 30000,
  /** Загрузка страницы ECU Editor: на стенде новая вкладка иногда грузится дольше минуты. */
  loadTimeoutMs: 120000,
  /** Вход ждёт список клиентов до 180 с. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 1.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    newTab: '1.1 Открывается новая вкладка браузера с ECU Editor.',
  },
};

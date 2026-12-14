const CASE_ID = 'AA-900264-001';

/** Данные кейса AA-900264-001: меню "Open ECU Profile" пустого ECU Editor с тремя способами открытия профиля. */
export const ECU_PROFILE_OPEN_MENU = {
  caseId: CASE_ID,
  title: 'Меню "Open ECU Profile" содержит три способа открытия профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    editor: '/wp/ecueditor',
  },
  /** Текст кнопки "Open ECU Profile" (в DOM " Open ECU Profile "). */
  openMenuButtonText: /^\s*Open ECU Profile\s*$/,
  /** Текст плейсхолдера пустого ECU Editor. */
  placeholderText: /^\s*Upload a new ECU Profile or open an existing one in ECU Editor\s*$/,
  /** Пункты дропдауна "Open ECU Profile" в порядке отображения. */
  optionNames: ['Upload ECU Profile', 'Select ECU Profile', 'View demo'],
  loadTimeoutMs: 60000,
  /** Вход с выбором портала и загрузка ECU Editor укладываются в 300 с. */
  testTimeoutMs: 300000,
  /* Пункт 1.1 Expected results приходит в тест фикстурой expectedResult из uiExpectedResults.json. */
};

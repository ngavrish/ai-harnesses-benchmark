const CASE_ID = 'AA-900266-001';

/** Данные кейса AA-900266-001: пункт "Select ECU Profile" открывает полноэкранное окно выбора профиля. */
export const ECU_PROFILE_SELECT_MODAL = {
  caseId: CASE_ID,
  title: '"Select ECU Profile" открывает полноэкранное окно "Select an ECU Profile"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пункт дропдауна "Open ECU Profile", выбираемый на шаге 1. */
  optionName: 'Select ECU Profile',
  /** Заголовок модального окна выбора профиля. */
  modalTitle: 'Select an ECU Profile',
  loadTimeoutMs: 60000,
  /** Вход с выбором портала и загрузка ECU Editor укладываются в 300 с. */
  testTimeoutMs: 300000,
  /* Пункт 1.1 Expected results приходит в тест фикстурой expectedResult из uiExpectedResults.json. */
};

const CASE_ID = 'AA-900273-001';

/** Данные кейса AA-900273-001: "+ New" → "Create ECU Profile" в папке Cal ID открывает визард с её данными. */
export const ECU_PROFILE_NEW_CREATE_PROFILE = {
  caseId: CASE_ID,
  title:
    '"+ New" → "Create ECU Profile" в папке Cal ID открывает визард на шаге "1. Review applicable vehicles" с данными Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Текст опции дропдауна "+ New" (в DOM с пробелами по краям). */
  createProfileOption: 'Create ECU Profile',
  loadTimeoutMs: 60000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Create ECU Profile".',
    wizardStep:
      '2.1 Открывается визард создания ECU-профиля на шаге "1. Review applicable vehicles".',
  },
};

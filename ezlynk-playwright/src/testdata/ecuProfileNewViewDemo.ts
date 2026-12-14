const CASE_ID = 'AA-900274-001';

/** Данные кейса AA-900274-001: "+ New" → "View demo" в папке Cal ID открывает demo-визард с её данными. */
export const ECU_PROFILE_NEW_VIEW_DEMO = {
  caseId: CASE_ID,
  title: '"View demo" в папке Cal ID открывает demo-визард с предзаполненными данными',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Текст опции дропдауна "+ New" (в DOM с пробелами по краям). */
  viewDemoOption: 'View demo',
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "View demo".',
    wizardStep:
      '2.1 Открывается визард создания demo ECU-профиля на шаге "1. Review applicable vehicles".',
  },
};

const CASE_ID = 'AA-900260-001';

/** Данные кейса AA-900260-001: ховер по папке Cal ID показывает "Add ECU Profile" и меню 3dot. */
export const ECU_PROFILE_CAL_ID_MENU = {
  caseId: CASE_ID,
  title: 'Ховер по папке Cal ID показывает "Add ECU Profile" и меню 3dot с "View demo"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Текст кнопки добавления профиля в строке папки (в DOM с пробелами по краям). */
  addButtonText: /^\s*Add ECU Profile\s*$/,
  /** Текст пункта дропдауна меню 3dot. */
  viewDemoText: /^\s*View demo\s*$/,
  loadTimeoutMs: 60000,
  /** Вход ждёт список клиентов до 180 с. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    hoverButtons:
      '1.1 Рядом с папкой отображаются кнопка "Add ECU Profile" и кнопка с иконкой 3dot.',
  },
};

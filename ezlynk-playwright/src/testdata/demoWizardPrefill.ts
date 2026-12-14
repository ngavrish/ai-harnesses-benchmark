const CASE_ID = 'AA-900269-001';

/** Данные кейса AA-900269-001: "View demo" в меню Cal ID открывает demo-визард с данными Cal ID. */
export const DEMO_WIZARD_PREFILL = {
  caseId: CASE_ID,
  title: '"View demo" в меню Cal ID открывает demo-визард с данными выбранного Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовок шага 1 demo-визарда в DOM (заглавные буквы рисует CSS). */
  stepTitle: '1. Review applicable vehicles',
  /** Число отображаемых шагов визарда: остальные скрыты классом hidden-step. */
  activeStepCount: 1,
  /** Вход ждёт список клиентов до 180 с. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 3.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с папкой отображается кнопка с иконкой 3dot.',
    viewDemo: '2.1 Открывается дропдаун с опцией "View demo".',
    wizardStep:
      '3.1 Открывается визард создания demo ECU-профиля на шаге "1. Review applicable vehicles".',
  },
};

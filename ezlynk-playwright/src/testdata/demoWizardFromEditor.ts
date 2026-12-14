const CASE_ID = 'AA-900267-001';

/** Данные кейса AA-900267-001: пункт "View demo" пустого ECU Editor открывает визард demo-профиля. */
export const DEMO_WIZARD_FROM_EDITOR = {
  caseId: CASE_ID,
  title: '"View demo" открывает визард demo-профиля на шаге "1. Choose applicable vehicles"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пункт дропдауна "Open ECU Profile", выбираемый на шаге 1. */
  optionName: 'View demo',
  /** Заголовок активного шага визарда в DOM (заглавные буквы рисует CSS). */
  stepTitle: '1. Choose applicable vehicles',
  /** Название поля ручного выбора машины на шаге 1. */
  makeFieldLabel: 'Make',
  /** Число отображаемых шагов визарда: остальные скрыты классом hidden-step. */
  activeStepCount: 1,
  /** Ожидание загрузки редактора, спиннера и закрытия визарда. */
  loadTimeoutMs: 60000,
  /** Вход с выбором портала и загрузка ECU Editor укладываются в 300 с. */
  testTimeoutMs: 300000,
  /* Пункт 1.1 Expected results приходит в тест фикстурой expectedResult из uiExpectedResults.json. */
};

const CASE_ID = 'AA-900268-001';

/** Данные кейса AA-900268-001: "Add ECU Profile" открывает визард с данными выбранного Cal ID. */
export const ECU_PROFILE_ADD_WIZARD_PREFILL = {
  caseId: CASE_ID,
  title:
    '"Add ECU Profile" открывает визард на шаге "1. Review applicable vehicles" с данными Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес списка папок Cal ID вкладки PUBLIC (первая страница — skip=0). */
  publicListApi: '/api/ECUProfile/list/public',
  /** Текст кнопки добавления профиля в строке папки (в DOM с пробелами по краям). */
  addButtonText: /^\s*Add ECU Profile\s*$/,
  /** Заголовок активного шага визарда в DOM (заглавные буквы рисует CSS). */
  stepTitle: '1. Review applicable vehicles',
  /** Подписи полей шага 1 в порядке отображения. */
  fieldLabels: ['Make', 'Years', 'Model', 'Engine', 'Transmission', 'Cal ID'] as const,
  /** Число отображаемых шагов визарда: остальные скрыты классом hidden-step. */
  activeStepCount: 1,
  loadTimeoutMs: 60000,
  /** Вход ждёт список клиентов до 180 с. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    addButton: '1.1 Рядом с папкой отображается кнопка "Add ECU Profile".',
    wizardStep:
      '2.1 Открывается визард создания ECU-профиля на шаге "1. Review applicable vehicles".',
  },
};

/** Подпись поля шага 1 визарда. */
export type WizardFieldLabel = (typeof ECU_PROFILE_ADD_WIZARD_PREFILL.fieldLabels)[number];

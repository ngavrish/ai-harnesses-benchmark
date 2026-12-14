const CASE_ID = 'AA-901369-001';

/** Исходные значения полей, которые нельзя изменить: Email и название компании. */
export type SupportUserInformationFixedValues = { email: string; companyName: string };

/**
 * Данные кейса AA-901369-001: эмплои администратора пытается изменить "Email" и "Company name"
 * в окне "USER INFORMATION". Тест ничего не сохраняет, поэтому общая учётная запись SUPPORT не меняется.
 */
export const SUPPORT_USER_INFORMATION_READ_ONLY = {
  caseId: CASE_ID,
  title: 'Email и название компании в "USER INFORMATION" изменить нельзя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Подписи строк окна. */
  emailLabel: 'Email',
  companyNameLabel: 'Company name',
  /** Текст, который тест пытается ввести в поле с клавиатуры. */
  typedText: 'AA901369',
  /** Пункты Expected results. */
  steps: {
    emailReadOnly: '1.1 Поле "Email" недоступно для редактирования.',
  },
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Поле "Company name" недоступно для редактирования.',
};

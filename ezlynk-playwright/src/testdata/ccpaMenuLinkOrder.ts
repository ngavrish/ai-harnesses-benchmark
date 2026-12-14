const CASE_ID = 'AA-901119-001';

/**
 * Данные кейса AA-901119-001: ссылка CCPA в меню пользователя под "Privacy Policy".
 * Учётные данные сотрудника поддержки (SUPPORT_EMAIL/SUPPORT_PASSWORD) читает базовая страница входа.
 */
export const CCPA_MENU_LINK_ORDER = {
  caseId: CASE_ID,
  title:
    'Ссылка "Do not Sell or Share My Personal Information…" находится в меню под "Privacy Policy"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  texts: {
    privacyPolicy: 'Privacy Policy',
    ccpaLink:
      'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information',
  },
  /** Пункт 1.1 — финальная проверка сценария. */
  expected:
    '1.1 Ссылка "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information" находится под ссылкой "Privacy Policy".',
};

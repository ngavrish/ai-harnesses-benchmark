const CASE_ID = 'AA-901120-001';

/**
 * Данные кейса AA-901120-001: у техника ссылка CCPA в меню пользователя под "Privacy Policy".
 * Учётные данные техника A (TECH_A_EMAIL/TECH_A_PASSWORD) читает страница входа техника.
 */
export const TECH_CCPA_MENU_LINK_ORDER = {
  caseId: CASE_ID,
  title:
    'У техника ссылка "Do not Sell or Share My Personal Information…" находится в меню под "Privacy Policy"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Ожидание снятия загрузки портала после входа. */
  loadTimeoutMs: 60_000,
  /** Пункт 1.1 — финальная проверка сценария. */
  expected:
    '1.1 Ссылка "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information" находится под ссылкой "Privacy Policy".',
};

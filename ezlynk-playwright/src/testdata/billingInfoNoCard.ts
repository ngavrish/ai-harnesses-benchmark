const CASE_ID = 'AA-901036-001';

/**
 * Данные кейса AA-901036-001: страница "Billing Info" техника без привязанной карты.
 * Тест ничего не создаёт и общие данные стенда не меняет.
 */
export const BILLING_INFO_NO_CARD = {
  caseId: CASE_ID,
  title:
    'Без карты на странице "Billing Info" в блоке "Active card" указано "None" и есть кнопка "Add new card"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  menuItem: 'Billing info',
  route: '/wp/billingInfo',
  /** Видимый заголовок страницы (в DOM "Billing info", регистр букв задаёт CSS). */
  pageTitle: 'Billing Info',
  activeCardLabel: 'Active card',
  noCardText: 'None',
  addCardButton: 'Add new card',
  pageLoadTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    billingInfoPage: '1.1 Открывается страница "Billing Info".',
    activeCardBlock: '1.2 В блоке "Active card" указано "None" и есть кнопка "Add new card".',
  },
};

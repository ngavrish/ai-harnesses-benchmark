const CASE_ID = 'AA-901045-001';

/** Данные кейса AA-901045-001: значок баланса и "Balance history" открывают экран "Balance History". */
export const BALANCE_HISTORY_OPEN = {
  caseId: CASE_ID,
  title: 'Значок баланса и "Balance history" в меню открывают экран "Balance History"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 240000,
  loadTimeoutMs: 60000,
  /** Адрес экрана "Balance History". */
  balanceReportPath: '/wp/balanceReport',
  /** Пункт выпадающего меню баланса. */
  menuItem: 'Balance history',
  /** Пункт 2.1: путь и видимый заголовок экрана. */
  screen: { path: '/wp/balanceReport', title: 'Balance History' },
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Открывается экран "Balance History".',
};

const CASE_ID = 'AA-901123-001';

/**
 * Данные кейса AA-901123-001: у техника ссылка CCPA в меню пользователя открывает страницу CCPA.
 * Учётные данные техника A (TECH_A_EMAIL/TECH_A_PASSWORD) читает страница входа техника.
 */
export const TECH_CCPA_LINK_OPENS_PAGE = {
  caseId: CASE_ID,
  title: 'У техника ссылка в меню открывает страницу /ccpa/doNotSellMyPersonalInformation',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  texts: {
    ccpaLink:
      'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information',
  },
  /** Путь страницы из Expected results 2.1 (сравнивается точно). */
  ccpaPath: '/ccpa/DoNotSellMyPersonalInformation',
  /** Ожидание появления новой вкладки после клика по ссылке. */
  newTabTimeoutMs: 10_000,
  /** Ожидание загрузки страниц. */
  loadTimeoutMs: 60_000,
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Открывается страница /ccpa/DoNotSellMyPersonalInformation.',
};

const CASE_ID = 'AA-900756-001';

/**
 * Данные кейса AA-900756-001: в меню demo-профиля, созданного с не-legacy конфигурацией (первая в списке
 * шага "3. Select configuration" — Default ECM), опция "Release notes" доступна.
 */
export const DEMO_RELEASE_NOTES = {
  caseId: CASE_ID,
  title: 'В меню demo-профиля "Release notes" доступны при не-legacy конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  releaseNotesOption: 'Release notes',
  /** Заголовок окна в DOM; заглавные буквы рисует CSS. */
  releaseNotesTitle: 'Release notes',
  /** Классы недоступного или скрытого пункта меню профиля. */
  unavailableClassPattern: /^(?!.*\b(disabled|ng-hide)\b)/,
  /** Открытие и закрытие окна "Release notes". */
  modalTimeoutMs: 120000,
  /** Вход, визард, создание demo-профиля и загрузка редактора. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    releaseNotes: '2.1 Опция "Release notes" доступна.',
  },
};

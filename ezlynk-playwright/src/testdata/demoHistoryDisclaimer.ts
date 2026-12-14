const CASE_ID = 'AA-900750-001';

/**
 * Данные кейса AA-900750-001: переход из истории браузера на demo-профиль, созданный менее 48 часов
 * назад, показывает дисклеймер о демонстрационном использовании.
 */
export const DEMO_HISTORY_DISCLAIMER = {
  caseId: CASE_ID,
  title:
    'Переход из истории браузера на demo-профиль в течение 48 часов показывает дисклеймер о демонстрационном использовании',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовок страницы demo-профиля в истории браузера (проверено вручную). */
  historyTitle: 'Demo ECU Profile - ECU Editor',
  /** Срок жизни demo-профиля: шаг 1 выполняется раньше. */
  lifetimeMs: 48 * 60 * 60 * 1000,
  /** Предел ожидания загрузки ECU Editor после выбора записи истории. */
  openTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    historyEntry: '1.1 В истории браузера отображается запись страницы demo-профиля.',
    disclaimer:
      '2.1 Отображается дисклеймер о том, что demo-профиль можно использовать только в демонстрационных целях.',
  },
};

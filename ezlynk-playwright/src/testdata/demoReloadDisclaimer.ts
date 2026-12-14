const CASE_ID = 'AA-900751-001';

/**
 * Данные кейса AA-900751-001: незакрытый дисклеймер demo-профиля отображается снова после обновления
 * страницы.
 */
export const DEMO_RELOAD_DISCLAIMER = {
  caseId: CASE_ID,
  title: 'Незакрытый дисклеймер demo-профиля отображается снова после обновления страницы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка в окне страницы: после обновления её нет — документ загружен заново. */
  windowMark: '__aa900751BeforeReload',
  /** Предел ожидания перезагрузки ECU Editor. */
  reloadTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    opened: '1.1 Отображается дисклеймер о демонстрационных целях.',
    reloaded:
      '2.1 Дисклеймер о том, что demo-профиль можно использовать только в демонстрационных целях, отображается снова.',
  },
};

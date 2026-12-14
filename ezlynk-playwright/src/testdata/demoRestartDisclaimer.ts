const CASE_ID = 'AA-900752-001';

/**
 * Данные кейса AA-900752-001: незакрытый дисклеймер demo-профиля отображается снова после закрытия и
 * повторного открытия браузера.
 */
export const DEMO_RESTART_DISCLAIMER = {
  caseId: CASE_ID,
  title:
    'Незакрытый дисклеймер demo-профиля отображается снова после закрытия и повторного открытия браузера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя каталога профиля пользователя браузера внутри каталога результатов теста. */
  profileDirName: 'aa900752-browser-profile',
  /** Поле email формы входа: видно, если после перезапуска браузера сессия не сохранилась. */
  loginEmailSelector: 'input[name="email"]',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    opened: '1.1 Отображается дисклеймер о демонстрационных целях.',
    reopened:
      '3.1 Дисклеймер о том, что demo-профиль можно использовать только в демонстрационных целях, отображается снова.',
  },
};

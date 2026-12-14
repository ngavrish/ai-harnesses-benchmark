const CASE_ID = 'AA-900749-001';

/**
 * Данные кейса AA-900749-001: прямая ссылка на demo-профиль, открытая в течение 48 часов после
 * создания, показывает дисклеймер о демонстрационном использовании.
 */
export const DEMO_LINK_DISCLAIMER = {
  caseId: CASE_ID,
  title:
    'Прямая ссылка на demo-профиль в течение 48 часов показывает дисклеймер о демонстрационном использовании',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Baseline-профиль шага "2. Select demo binary": общий стендовый, только ECM — на шаге 3 одна секция
   * конфигураций. Только читается.
   */
  baseline: 'test new baseline profile with only ECM file',
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    binary: '2. Select demo binary',
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  /** Адрес ECU Editor demo-профиля: /wp/ecueditor/{id}?ecuProfileReturnUrl=... */
  editorUrlPattern: /\/wp\/ecueditor\/\d+\?ecuProfileReturnUrl=/,
  /** Путь ECU Editor: по нему видно, что "Cancel" увёл из редактора. */
  editorPathPrefix: '/wp/ecueditor/',
  /** Дисклеймер demo-профиля (проверено вручную). */
  disclaimer: {
    title: 'DISCLAIMER',
    /** Фраза о том, что demo-профиль можно использовать только в демонстрационных целях. */
    demoOnly: 'Live Demo ECU Profiles can be used for demonstration purposes only.',
    cancel: 'Cancel',
  },
  /** Срок жизни прямой ссылки demo-профиля: шаг 1 выполняется раньше. */
  linkLifetimeMs: 48 * 60 * 60 * 1000,
  /** Предел ожидания создания demo-профиля ("Open" → POST /api/ECUProfile/Demo, до ~10 с) и загрузки редактора. */
  openTimeoutMs: 120000,
  /** Вход, визард и создание demo-профиля. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    disclaimer:
      '1.1 Отображается дисклеймер о том, что demo-профиль можно использовать только в демонстрационных целях.',
  },
};

const CASE_ID = 'AA-900758-001';

/**
 * Данные кейса AA-900758-001: "Switch configuration" в demo-профиле открывает визард смены конфигурации
 * с предвыбранными текущими ECM-/TCM-конфигурациями.
 */
export const DEMO_SWITCH_CONFIG_PREFILL = {
  caseId: CASE_ID,
  title:
    '"Switch configuration" в demo-профиле открывает визард с предвыбранными текущими ECM-/TCM-конфигурациями',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Baseline-профиль с ECM- и TCM-файлами шага "2. Select demo binary": общий стендовый, только
   * читается (проверено вручную 05.12.2026).
   */
  baseline: 'test new baseline profile',
  /** Текущие конфигурации demo-профиля по модулям: выбираются на шаге 1, ожидаются в визарде (3.1). */
  configurations: {
    ECM: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    TCM: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
  },
  openButton: 'Open',
  switchOption: 'Switch configuration',
  /** Заголовок визарда в DOM; заглавные буквы рисует CSS. */
  wizardTitle: 'Switch configuration',
  /** Загрузка редактора, создание demo-профиля, открытие и закрытие визарда. */
  editorTimeoutMs: 120000,
  /** Вход, визард "View demo", создание demo-профиля и уборка. */
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    option: '2.1 Опция "Switch configuration" доступна.',
    wizard:
      '3.1 Открывается визард смены конфигурации; для модуля ECM предварительно выбрана "Ford 2011-2012 6.7L PK/CC - Engine_081423", для модуля TCM — "Ford 2011-2014 6.7L PK/CC - Transmission_091422".',
  },
};

/** Модуль ECU-профиля в списках конфигураций. */
export type DemoConfigModule = keyof typeof DEMO_SWITCH_CONFIG_PREFILL.configurations;

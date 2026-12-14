import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900646-001';

/**
 * Формирует экранированный фрагмент регулярного выражения для текста.
 * @param text — Текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, 'i');
}

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900646 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900646 Custom ECM r${attempt}`);
}

/**
 * Формирует имя своей черновой копии профиля кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900646 copy r<N> <метка прогона>".
 */
function buildCopyName(attempt: number): string {
  return createRunName(`AA-900646 copy r${attempt}`);
}

/**
 * Формирует название шага проверки кнопки "Switch configuration" для пункта Expected results.
 * @param item — Номер пункта (1.1, 3.1, 5.1).
 * @param configType — Тип конфигурации профиля.
 * @param check — Что проверяется у кнопки.
 * @returns Название шага.
 */
function buildButtonStep(item: string, configType: string, check: string): string {
  return `${item} Для профиля с ${configType}-конфигурацией доступна кнопка "Switch configuration" (${check})`;
}

/** Данные кейса AA-900646-001: кнопка "Switch configuration" при наведении на профиль для любого типа конфигурации. */
export const CONFIGURATION_SWITCH_BUTTON = {
  caseId: CASE_ID,
  title:
    'Кнопка "Switch configuration" доступна при наведении на профиль для любого типа конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM", а "AAT-REAL AA-900675 copy" использует default-конфигурацию: ' +
          'Preconditions создают свою Custom ECM-конфигурацию и черновую копию "AAT-REAL pub 5" с меткой ' +
          'прогона и переключают ECM копии на неё; шаги 2–3 выполняются на ней. Cleanup удаляет копию и ' +
          'конфигурацию.',
      },
    ],
  },
  buildExactPattern,
  buildCustomConfigName,
  buildCopyName,
  buildButtonStep,
  /** Default-конфигурация (стартовая страница) и её профиль. */
  defaultConfig: {
    name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    profile: 'AAT-REAL ECMTCM 1',
  },
  /** Extended-конфигурация стенда и её профиль. */
  extendedConfig: {
    name: 'AAT-REAL Extended ECM',
    profile: 'AAT-REAL AA-900676 copy',
  },
  buttonText: /^\s*Switch configuration\s*$/,
  /** Страница списка "Configurations". */
  routes: { configurations: '/wp/ecuMapConfigs' },
  /** Путь порции списка "Configurations", которую запрашивает само приложение. */
  api: { configurations: '/api/ecuMapConfigs' },
  /** Адрес вкладки "ECU PROFILES" конфигурации. */
  ecuProfilesUrl: /\/wp\/ecuMapConfigs\/\d+\/ecu-profiles/,
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  tabs: {
    ecuProfiles: /^\s*ecu\s+profiles\s*\(\d+\)\s*$/i,
    /** Число профилей в названии вкладки "ECU PROFILES (N)". */
    counter: /\((\d+)\)/,
  },
  selectors: {
    tab: 'a.tab',
    row: 'app-table-body-row',
    profileName: '.profile-name-link',
    configName: '.name-cell-title',
    switchButton: 'app-button[test-id$="_switch"]',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  /** Загрузка страницы и порции списка. */
  loadTimeoutMs: 60_000,
  /** Таймаут теста: конфигурация визардом, копия, переключение, три списка и удаление. */
  testTimeoutMs: 540_000,
  steps: {
    customList: '2.1 Открывается список профилей, использующих custom-конфигурацию',
    customCount: '2.1 В списке custom-конфигурации только профиль, использующий её (своя копия)',
    extendedList: '4.1 Открывается список профилей, использующих extended-конфигурацию',
  },
  /** Сколько профилей техника используют свою custom-конфигурацию кейса (только своя копия). */
  customProfileCount: 1,
  expected: '5.1 Для профиля с extended-конфигурацией доступна кнопка "Switch configuration".',
};

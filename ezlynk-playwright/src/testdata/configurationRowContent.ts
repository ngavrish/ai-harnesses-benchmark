import { createRunName } from './runData.js';

const CASE_ID = 'AA-900624-001';
/** Cal ID, связанный со всеми конфигурациями кейса. */
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Ожидаемая строка списка "Configurations" (data-model.md ExpectedConfigurationRow). */
export type ExpectedConfigurationRow = {
  /** Пояснение для названия шага проверки. */
  label: string;
  name: string;
  /** Cal ID, который должен быть среди связанных Cal ID строки. */
  calId: string;
  type: 'Default' | 'Custom' | 'Extended';
  module: 'ECM' | 'TCM';
};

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
 * Формирует регулярное выражение списка Cal ID через запятую, содержащего заданный Cal ID.
 * @param calId — Ожидаемый Cal ID.
 * @returns Регулярное выражение для полного текста списка.
 */
function buildCalIdListPattern(calId: string): RegExp {
  const item = '[A-Z0-9_]+';
  return new RegExp(
    `^\\s*(${item}\\s*,\\s*)*${formatRegExpLiteral(calId)}(\\s*,\\s*${item})*\\s*$`,
  );
}

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900624 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900624 Custom ECM r${attempt}`);
}

/**
 * Формирует ожидаемые строки кейса в порядке Test Data.
 * @param customName — Имя своей Custom ECM-конфигурации, созданной в Preconditions.
 * @returns Ожидаемые строки списка.
 */
function buildExpectedRows(customName: string): ExpectedConfigurationRow[] {
  return [
    { label: 'Custom ECM', name: customName, calId: CAL_ID, type: 'Custom', module: 'ECM' },
    {
      label: 'Extended ECM',
      name: 'AAT-REAL Extended ECM',
      calId: CAL_ID,
      type: 'Extended',
      module: 'ECM',
    },
    {
      label: 'Default ECM',
      name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
      calId: CAL_ID,
      type: 'Default',
      module: 'ECM',
    },
    {
      label: 'Default TCM',
      name: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
      calId: CAL_ID,
      type: 'Default',
      module: 'TCM',
    },
  ];
}

/**
 * Формирует название шага проверки пункта 1.1–1.4 для строки конфигурации.
 * @param item — Пункт Expected results: name (1.1), calIds (1.2), type (1.3), module (1.4).
 * @param row — Ожидаемая строка.
 * @returns Текст шага с номером пункта.
 */
function buildRowStep(
  item: 'name' | 'calIds' | 'type' | 'module',
  row: ExpectedConfigurationRow,
): string {
  if (item === 'name')
    return `1.1 В столбце "Configuration Name" отображается имя ${row.label}-конфигурации "${row.name}"`;
  if (item === 'calIds')
    return `1.2 Под именем "${row.name}" отображается список связанных Cal ID с ${row.calId}`;
  if (item === 'type')
    return `1.3 В столбце "Type" для "${row.name}" отображается тип "${row.type}"`;
  return `1.4 В столбце "Module" для "${row.name}" отображается модуль "${row.module}"`;
}

/** Данные кейса AA-900624-001: строки списка "Configurations" техника A. */
export const CONFIGURATION_ROW_CONTENT = {
  caseId: CASE_ID,
  title: 'Строка конфигурации отображает имя, Cal ID, тип и модуль',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv, Cal ID F_SUPERDUTY_1112_67LCA) с меткой прогона; ' +
          'Cleanup удаляет её. Общие конфигурации только читаются.',
      },
    ],
  },
  buildExactPattern,
  buildCalIdListPattern,
  buildCustomConfigName,
  buildExpectedRows,
  columns: {
    name: 'Configuration Name',
    type: 'Type',
    module: 'Module',
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
  },
  pageTitle: /^Configurations - /,
  loadTimeoutMs: 60_000,
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  buildRowStep,
  expected: '1.4 В столбце "Module" отображается модуль конфигурации: "ECM" или "TCM".',
};

import { createRunName } from './runData.js';

const CASE_ID = 'AA-900622-001';

/** Ожидаемая строка списка "Configurations" (data-model.md ExpectedConfiguration). */
export type ExpectedConfiguration = {
  /** Пояснение для названия шага проверки. */
  label: string;
  name: string;
  type: 'Default' | 'Custom' | 'Extended';
  module: 'ECM' | 'TCM';
};

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900622 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900622 Custom ECM r${attempt}`);
}

/**
 * Формирует ожидаемые строки списка: две default-конфигурации, своя Custom ECM и "AAT-REAL Extended ECM".
 * @param customName — Имя своей Custom ECM-конфигурации, созданной в Preconditions.
 * @returns Ожидаемые строки списка в порядке Test Data.
 */
function buildExpectedRows(customName: string): ExpectedConfiguration[] {
  return [
    {
      label: 'default ECM',
      name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
      type: 'Default',
      module: 'ECM',
    },
    {
      label: 'default TCM',
      name: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
      type: 'Default',
      module: 'TCM',
    },
    { label: 'custom техника', name: customName, type: 'Custom', module: 'ECM' },
    {
      label: 'extended техника',
      name: 'AAT-REAL Extended ECM',
      type: 'Extended',
      module: 'ECM',
    },
  ];
}

/** Данные кейса AA-900622-001: список "Configurations" техника A. */
export const CONFIGURATIONS_LIST_CONTENT = {
  caseId: CASE_ID,
  title:
    'Список "Configurations" содержит default-конфигурации и custom/extended-конфигурации активного техника',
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
  buildCustomConfigName,
  buildExpectedRows,
  routes: {
    configurations: '/wp/ecuMapConfigs',
    customers: '/wp/customers',
  },
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
  },
  pageTitle: /^Configurations - /,
  loadTimeoutMs: 60_000,
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  /**
   * Название шага проверки пункта 1.1 для одной строки.
   * @param row — Ожидаемая строка.
   * @returns Текст шага с номером пункта.
   */
  buildRowStep: (row: ExpectedConfiguration): string =>
    `1.1 В списке отображается ${row.label}-конфигурация "${row.name}" (${row.type}, ${row.module})`,
  expected:
    '1.1 В списке отображаются default-конфигурации и custom/extended-конфигурации активного техника.',
};

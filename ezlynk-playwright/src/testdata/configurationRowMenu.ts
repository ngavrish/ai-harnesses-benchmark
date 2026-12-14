import { createRunName } from './runData.js';

const CASE_ID = 'AA-900632-001';

/** Строка кейса, на которую наводится курсор (data-model.md MenuRow). */
export type MenuRow = {
  /** Номер шага кейса. */
  step: 1 | 2;
  /** Пункт Expected results. */
  item: '1.1' | '2.1';
  kind: 'custom' | 'extended';
  name: string;
};

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900632 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900632 Custom ECM r${attempt}`);
}

/**
 * Формирует строки кейса в порядке шагов.
 * @param customName — Имя своей Custom ECM-конфигурации, созданной в Preconditions.
 * @returns Строки custom- (шаг 1) и extended-конфигурации (шаг 2).
 */
function buildMenuRows(customName: string): MenuRow[] {
  return [
    { step: 1, item: '1.1', kind: 'custom', name: customName },
    { step: 2, item: '2.1', kind: 'extended', name: 'AAT-REAL Extended ECM' },
  ];
}

/**
 * Формирует название проверки пункта 1.1 / 2.1 для строки.
 * @param row — Строка кейса.
 * @returns Текст пункта Expected results с номером.
 */
function buildMenuStep(row: MenuRow): string {
  return `${row.item} В строке ${row.kind}-конфигурации доступна кнопка с иконкой 3dot`;
}

/** Данные кейса AA-900632-001: меню 3dot в строках custom- и extended-конфигураций. */
export const CONFIGURATION_ROW_MENU = {
  caseId: CASE_ID,
  title: 'Меню custom- и extended-конфигураций доступно при наведении на строку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          'с меткой прогона ("Add configuration"); Cleanup удаляет её. "AAT-REAL Extended ECM" только читается.',
      },
    ],
  },
  buildCustomConfigName,
  buildMenuRows,
  buildMenuStep,
  /** Кнопка меню строки (3dot). */
  menuButtonSelector: 'app-ecu-map-config-context-menu app-context-menu .dropdown-icon',
  /** Иконка 3dot кнопки меню. */
  menuIconSelector: 'img.more-icon-hover[src$="/more-icon.svg"]',
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  expected: '2.1 В строке extended-конфигурации доступна кнопка с иконкой 3dot.',
};

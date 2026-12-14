import { createRunName } from './runData.w5.js';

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

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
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
  buildExactPattern,
  buildCustomConfigName,
  buildMenuRows,
  buildMenuStep,
  routes: {
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует путь страницы конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки "MAIN INFO" конфигурации.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
  },
  /** Запросы, которые отправляет само приложение (только для ожидания ответов). */
  api: {
    customers: '/api/Customer/list',
    configurations: '/api/ecuMapConfigs',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
  },
  /** Визард "Add configuration": своя Custom ECM-конфигурация для Cal ID кейса. */
  configWizard: {
    calId: 'F_SUPERDUTY_1112_67LCA',
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
    buttons: { create: 'Create', delete: 'Delete' },
  },
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании и удалении конфигурации бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  pageTitle: /^Configurations - /,
  loadTimeoutMs: 60_000,
  /** Кнопка меню строки (3dot). */
  menuButtonSelector: 'app-ecu-map-config-context-menu app-context-menu .dropdown-icon',
  /** Иконка 3dot кнопки меню. */
  menuIconSelector: 'img.more-icon-hover[src$="/more-icon.svg"]',
  /** Таймаут теста: создание конфигурации визардом, список и удаление. */
  testTimeoutMs: 300_000,
  expected: '2.1 В строке extended-конфигурации доступна кнопка с иконкой 3dot.',
};

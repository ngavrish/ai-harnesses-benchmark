import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900635-001';
/** Cal ID, связанный со всеми конфигурациями кейса. */
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
/** Имя файла custom/extended-конфигураций кейса. */
const FILE_NAME = 'sample_config.csv';

/** Ожидаемые сведения вкладки "MAIN INFO" (data-model.md ExpectedMainInfo). */
export type ExpectedMainInfo = {
  /** Пояснение для названия шага проверки. */
  label: string;
  name: string;
  module: 'ECM';
  type: 'Custom' | 'Extended' | 'Default';
  /** Cal ID, который должен быть среди связанных Cal ID. */
  calId: string;
  /** Имя файла; null — имени файла быть не должно (default). */
  fileName: string | null;
  /** Номер пункта Expected results для сведений блока: 1.1 (custom) или 2.1. */
  item: '1.1' | '2.1';
  /** Номер пункта Expected results для имени файла: 1.2 (custom) или 2.1. */
  fileItem: '1.2' | '2.1';
};

/** Проверяемое сведение вкладки "MAIN INFO". */
export type MainInfoField =
  'module' | 'uploaded' | 'typeLabel' | 'type' | 'calIdsHeader' | 'calId' | 'fileName';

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
 * @returns Имя "AA-900635 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900635 Custom ECM r${attempt}`);
}

/**
 * Формирует ожидаемые сведения конфигураций кейса в порядке шагов.
 * @param customName — Имя своей Custom ECM-конфигурации, созданной в Preconditions.
 * @returns Сведения custom (шаг 1), extended и default (шаг 2).
 */
function buildExpectedInfos(customName: string): ExpectedMainInfo[] {
  return [
    {
      label: 'custom',
      name: customName,
      module: 'ECM',
      type: 'Custom',
      calId: CAL_ID,
      fileName: FILE_NAME,
      item: '1.1',
      fileItem: '1.2',
    },
    {
      label: 'extended',
      name: 'AAT-REAL Extended ECM',
      module: 'ECM',
      type: 'Extended',
      calId: CAL_ID,
      fileName: FILE_NAME,
      item: '2.1',
      fileItem: '2.1',
    },
    {
      label: 'default',
      name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
      module: 'ECM',
      type: 'Default',
      calId: CAL_ID,
      fileName: null,
      item: '2.1',
      fileItem: '2.1',
    },
  ];
}

/**
 * Формирует название шага проверки сведения "MAIN INFO" с номером пункта.
 * @param field — Проверяемое сведение.
 * @param info — Ожидаемые сведения конфигурации.
 * @returns Текст шага с номером пункта.
 */
function buildInfoStep(field: MainInfoField, info: ExpectedMainInfo): string {
  const subject = `${info.label}-конфигурации "${info.name}"`;
  if (field === 'module')
    return `${info.item} В "CONFIGURATION INFO" ${subject} отображается модуль "${info.module}"`;
  if (field === 'uploaded')
    return `${info.item} В "CONFIGURATION INFO" ${subject} отображается дата "Uploaded"`;
  if (field === 'typeLabel')
    return `${info.item} В "CONFIGURATION INFO" ${subject} отображается поле "Type"`;
  if (field === 'type')
    return `${info.item} В поле "Type" ${subject} отображается тип "${info.type}"`;
  if (field === 'calIdsHeader')
    return `${info.item} У ${subject} отображается блок "LINKED CAL IDS"`;
  if (field === 'calId')
    return `${info.item} В "LINKED CAL IDS" ${subject} отображается Cal ID ${info.calId}`;
  return info.fileName
    ? `${info.fileItem} Для ${subject} отображается имя файла ${info.fileName}`
    : `${info.fileItem} Для ${subject} имя файла не отображается`;
}

/** Данные кейса AA-900635-001: вкладка "MAIN INFO" custom-, extended- и default-конфигураций. */
export const CONFIGURATION_MAIN_INFO = {
  caseId: CASE_ID,
  title: 'Вкладка "MAIN INFO" отображает сведения о выбранной конфигурации',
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
  buildExpectedInfos,
  buildInfoStep,
  /** Вкладка "MAIN INFO" (регистр задаёт CSS). */
  mainInfoTab: /^\s*main\s+info\s*$/i,
  panelTitles: {
    configurationInfo: /^\s*configuration\s+info\s*$/i,
    linkedCalIds: /^\s*linked\s+cal\s+ids\s*$/i,
  },
  /** Дата загрузки: "Uploaded MM/DD/YYYY". */
  uploadedPattern: /Uploaded\s+\d{2}\/\d{2}\/\d{4}/,
  typeLabel: 'Type',
  selectors: {
    tab: 'a.tab',
    panel: 'app-panel',
    panelHeader: 'app-panel-header',
    moduleBadge: '.config-file-badge',
    uploaded: '.uploaded, .default-config-file',
    typeLabel: '.type-pair app-pair-key',
    typeBadge: '.type-pair app-badge',
    fileName: '.file-name',
    calIdItem: '.linked-cal-id-list__item',
    lastCrumb: 'app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title',
  },
  routes: {
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    configurations: '/api/ecuMapConfigs',
  },
  /** Адрес вкладки "MAIN INFO" страницы конфигурации. */
  mainInfoUrl: /\/wp\/ecuMapConfigs\/\d+\/info(\?.*)?$/,
  /** Адрес страницы конфигурации после клика по имени. */
  configPageUrl: /\/wp\/ecuMapConfigs\/\d+(\/|$)/,
  /** Таймаут теста: создание конфигурации визардом, три страницы конфигураций и удаление. */
  testTimeoutMs: 300_000,
  expected:
    '2.1 Для "AAT-REAL Extended ECM" отображаются модуль "ECM", дата "Uploaded", "Type", имя файла ' +
    'sample_config.csv и связанный Cal ID F_SUPERDUTY_1112_67LCA; для "Ford 2011-2012 6.7L PK/CC - ' +
    'Engine_081423" отображаются модуль "ECM", дата "Uploaded", "Type" и связанные Cal ID, в том числе ' +
    'F_SUPERDUTY_1112_67LCA, а имя файла не отображается.',
};

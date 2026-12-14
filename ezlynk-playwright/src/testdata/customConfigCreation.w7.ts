import { createRunName } from './runData.w5.js';
import { type ConfigModule, SWITCH_CUSTOM_CONFIG } from './switchCustomConfig.w7.js';

const CASE_ID = 'AA-900653-001';

/** Номер повтора теста в именах данных кейса; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * TCM-конфигурация "AAT-PREP SD TCM config.csv" (заявка PREP-FILE-7): файла на стенде нет, поэтому тест
 * формирует CSV в формате стенда — две категории и одна карта.
 */
const TCM_CONFIG_CSV = [
  'Unique ID,Address,NAME,DESC,UNITS,Type,Elements,Size,Endian,Signed,Math,Adder,Precision,MIN,MAX,LEVEL,AXIS,CATEGORY 1,CATEGORY 2,CATEGORY 3,MANUAL DATA',
  'FFFF,0x0000,AA900653 TCM maps,,0,C,0,0,0,0,0,0,0,0,0,0,0,F1,0,0,',
  'FFFF,0x0000,AA900653 parameters,,0,C,0,0,0,0,0,0,0,0,0,0,0,F2,0,0,',
  'C900,0X1000,AA900653 Parameter 1,,PCI,N,1,2,LSB,S,1,0,0,0,4000,1,,F1,F2,,',
].join('\n');

/** Пункты Expected results одного прохода визарда (ECM или TCM). */
export type CustomConfigPassExpected = {
  wizard: string;
  type: string;
  module: string;
  next: string;
  created: string;
};

/**
 * Данные кейса AA-900653-001: создание custom-конфигураций ECM и TCM визардом "Add configuration"
 * открывает страницу созданной конфигурации.
 */
export const CUSTOM_CONFIG_CREATION = {
  caseId: CASE_ID,
  title: 'Создание custom-конфигурации ECM или TCM открывает страницу созданной конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Файла "AAT-PREP SD TCM config.csv" (PREP-FILE-7) на стенде нет: тест формирует TCM CSV с этим именем. ' +
          'sample_config.csv скачивается ссылкой "Sample file" визарда. Имена конфигураций дополнены меткой ' +
          'прогона; Cal ID не привязываются (шаг "4. Link Cal IDs" необязателен).',
      },
    ],
  },
  repeat,
  /**
   * Имя конфигурации кейса для модуля.
   * @param module ECM или TCM.
   * @returns "AA-900653-custom-<модуль> r<N> <метка прогона>".
   */
  buildConfigName: (module: ConfigModule): string =>
    createRunName(`AA-900653-custom-${module} r${repeat.index}`),
  files: {
    ecm: SWITCH_CUSTOM_CONFIG.configWizard.sampleFileName,
    tcm: { name: 'AAT-PREP SD TCM config.csv', mimeType: 'text/csv', text: TCM_CONFIG_CSV },
  },
  wizardTitles: {
    selectType: /^\s*1\. Select type and module\s*$/i,
    ...SWITCH_CUSTOM_CONFIG.configWizard.titles,
  },
  radios: {
    custom: 'type-custom',
    extended: 'type-extended',
    ecm: 'module-ecm',
    tcm: 'module-tcm',
  },
  /** Класс выбранного переключателя ("dot checked"). */
  checkedClass: /(^|\s)checked(\s|$)/,
  /** Класс невыбранного переключателя. */
  uncheckedClass: /^(?![\s\S]*(^|\s)checked(\s|$))[\s\S]*$/,
  pairLabels: { file: 'Configuration file', type: 'Type' },
  typeCustom: /^\s*Type\s+Custom\s*$/i,
  pageTitles: {
    list: 'Configurations - EZ LYNK',
    config: 'Viewing Configuration - EZ LYNK',
  },
  buttons: { create: 'Create', delete: SWITCH_CUSTOM_CONFIG.buttons.delete },
  menu: { delete: SWITCH_CUSTOM_CONFIG.menu.delete },
  routes: {
    configurations: SWITCH_CUSTOM_CONFIG.routes.configurations,
    buildConfigInfo: SWITCH_CUSTOM_CONFIG.routes.buildConfigInfo,
  },
  /** Пути запросов, которые отправляет само приложение (ответы ждутся через waitForResponse). */
  api: {
    configs: SWITCH_CUSTOM_CONFIG.api.configs,
    validateConfigFile: SWITCH_CUSTOM_CONFIG.api.validateConfigFile,
    buildConfig: SWITCH_CUSTOM_CONFIG.api.buildConfig,
  },
  /** Задержка app-button после появления шага визарда. */
  buttonClickDelayMs: SWITCH_CUSTOM_CONFIG.buttonClickDelayMs,
  buildExactPattern: SWITCH_CUSTOM_CONFIG.buildExactPattern,
  /**
   * Формирует шаблон адреса страницы по точному пути (параметры запроса допускаются).
   * @param path Путь страницы.
   * @returns Регулярное выражение адреса.
   */
  buildRoutePattern: (path: string): RegExp =>
    new RegExp(`^https?://[^/]+${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?.*)?$`),
  slowResponseTimeoutMs: SWITCH_CUSTOM_CONFIG.slowResponseTimeoutMs,
  /** Таймаут теста: вход, две конфигурации и уборка. */
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ECM: {
      wizard: '1.1 Открывается окно "1. SELECT TYPE AND MODULE".',
      type: '2.1 Вариант "CUSTOM CONFIGURATION" выбран.',
      module: '3.1 Модуль "ECM" выбран.',
      next: '4.1 Открывается следующий шаг создания конфигурации.',
      created: '5.1 Конфигурация "AA-900653-custom-ECM" создана; открывается её страница.',
    } as CustomConfigPassExpected,
    list: '6.1 Открывается список конфигураций.',
    TCM: {
      wizard: '7.1 Открывается окно "1. SELECT TYPE AND MODULE".',
      type: '8.1 Вариант "CUSTOM CONFIGURATION" выбран.',
      module: '9.1 Модуль "TCM" выбран.',
      next: '10.1 Открывается следующий шаг создания конфигурации.',
      created: '11.1 Конфигурация "AA-900653-custom-TCM" создана; открывается её страница.',
    } as CustomConfigPassExpected,
  },
};

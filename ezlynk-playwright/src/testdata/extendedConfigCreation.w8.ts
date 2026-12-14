import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900654-001';

/** Модуль конфигурации кейса. */
export type ExtendedConfigModule = 'ECM' | 'TCM';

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
 * Формирует имя новой Extended-конфигурации кейса с номером повтора и меткой прогона.
 * @param module — ECM или TCM.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900654-extended-<модуль> r<N> <метка прогона>".
 */
function buildConfigName(module: ExtendedConfigModule, attempt: number): string {
  return createRunName(`AA-900654-extended-${module} r${attempt}`);
}

/**
 * Минимальный CSV Extended-конфигурации TCM (PREP-FILE-7 "AAT-PREP SD TCM config.csv" на стенде нет):
 * заголовок, две строки категорий и один параметр. Стенд принимает его проверкой validateFile.
 */
const TCM_CONFIG_CSV = [
  'Unique ID,Address,NAME,DESC,UNITS,Type,Elements,Size,Endian,Signed,Math,Adder,Precision,MIN,MAX,LEVEL,AXIS,CATEGORY 1,CATEGORY 2,CATEGORY 3,MANUAL DATA',
  'FFFF,0x0000,AA900654 TCM maps,,0,C,0,0,0,0,0,0,0,0,0,0,0,F1,0,0,',
  'FFFF,0x0000,AA900654 parameters,,0,C,0,0,0,0,0,0,0,0,0,0,0,F2,0,0,',
  'C900,0X1000,AA900654 Parameter 1,,PCI,N,1,2,LSB,S,1,0,0,0,4000,1,,F1,F2,,',
].join('\n');

/** Данные кейса AA-900654-001: создание Extended ECM/TCM-конфигурации открывает её страницу. */
export const EXTENDED_CONFIG_CREATION = {
  caseId: CASE_ID,
  title: 'Создание extended-конфигурации ECM или TCM открывает страницу созданной конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'PREP-FILE-7: файла "AAT-PREP SD TCM config.csv" нет ни в материалах кейса, ни на стенде — ' +
          'загружается сгенерированный минимальный TCM CSV под этим именем; sample_config.csv скачивается ' +
          'ссылкой "Sample file" визарда. Имена конфигураций — с номером повтора и меткой прогона.',
      },
    ],
  },
  buildExactPattern,
  buildConfigName,
  /** Файлы конфигураций по модулям. */
  files: {
    ECM: 'sample_config.csv',
    TCM: 'AAT-PREP SD TCM config.csv',
  } as Record<ExtendedConfigModule, string>,
  tcmCsv: TCM_CONFIG_CSV,
  wizardTitles: {
    selectTypeAndModule: '1. SELECT TYPE AND MODULE',
    upload: '2. UPLOAD CONFIGURATION FILE',
  },
  typeOption: 'type-extended',
  typeLabel: 'EXTENDED DEFAULT CONFIGURATION',
  /** Класс отмеченной точки переключателя. */
  checkedDotClass: /(^|\s)checked(\s|$)/,
  configPage: {
    title: /^Viewing Configuration - /,
    fileLabel: 'Configuration file',
    typeLabel: 'Type',
    typeValue: 'Extended',
    /**
     * Формирует шаблон адреса страницы созданной конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Шаблон адреса "/wp/ecuMapConfigs/<id>/info".
     */
    buildUrl: (id: number): RegExp => new RegExp(`/wp/ecuMapConfigs/${id}/info$`),
  },
  list: {
    url: /\/wp\/ecuMapConfigs(\?|$)/,
    title: /^Configurations - /,
    sidebarLink: 'a.sidebar-item[href="/wp/ecuMapConfigs"]',
    row: 'app-table-body-row',
  },
  api: {
    configurations: '/api/ecuMapConfigs',
  },
  /** Таймаут теста: две конфигурации визардом и их удаление. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results; пункт 11.1 приходит фикстурой expectedResult. */
  expected: {
    ECM: {
      wizard: '1.1 Открывается окно "1. SELECT TYPE AND MODULE".',
      type: '2.1 Вариант "EXTENDED DEFAULT CONFIGURATION" выбран.',
      module: '3.1 Модуль "ECM" выбран.',
      upload: '4.1 Открывается шаг "2. UPLOAD CONFIGURATION FILE".',
      created: '5.1 Конфигурация "AA-900654-extended-ECM" создана; открывается её страница.',
    },
    list: '6.1 Открывается список конфигураций.',
    TCM: {
      wizard: '7.1 Открывается окно "1. SELECT TYPE AND MODULE".',
      type: '8.1 Вариант "EXTENDED DEFAULT CONFIGURATION" выбран.',
      module: '9.1 Модуль "TCM" выбран.',
      upload: '10.1 Открывается шаг "2. UPLOAD CONFIGURATION FILE".',
      created: '11.1 Конфигурация "AA-900654-extended-TCM" создана; открывается её страница.',
    },
  },
};

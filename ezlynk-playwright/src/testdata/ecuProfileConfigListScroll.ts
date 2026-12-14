import { createRunName } from './runData.js';

const CASE_ID = 'AA-900411-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Префикс имён своих Custom ECM-конфигураций кейса (перед номером повтора и меткой прогона). */
const CONFIG_PREFIX = 'AA-900411 Custom ECM';

/**
 * Минимальный CSV Custom-конфигурации ECM: заголовок, две строки категорий и один параметр по адресу 0X1000.
 */
const ECM_CUSTOM_CSV = [
  'Unique ID,Address,NAME,DESC,UNITS,Type,Elements,Size,Endian,Signed,Math,Adder,Precision,MIN,MAX,LEVEL,AXIS,CATEGORY 1,CATEGORY 2,CATEGORY 3,MANUAL DATA',
  'FFFF,0x0000,AA900411 ECM maps,,0,C,0,0,0,0,0,0,0,0,0,0,0,F1,0,0,',
  'FFFF,0x0000,AA900411 parameters,,0,C,0,0,0,0,0,0,0,0,0,0,0,F2,0,0,',
  'C900,0X1000,AA900411 Parameter 1,,PCI,N,1,2,LSB,S,1,0,0,0,4000,1,,F1,F2,,',
].join('\n');

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона.
 * @param attempt Номер повтора и попытки теста.
 * @param index Порядковый номер конфигурации в подготовке (с 1).
 * @returns Имя "AA-900411 Custom ECM r<N> f<K> <метка прогона>".
 */
function buildConfigName(attempt: number, index: number): string {
  return createRunName(`${CONFIG_PREFIX} r${attempt} f${index}`);
}

/** Данные кейса AA-900411-001: список "ECM CONFIGURATION" шага 4 визарда и его вертикальный скролл. */
export const ECU_PROFILE_CONFIG_LIST_SCROLL = {
  caseId: CASE_ID,
  title: 'Списки конфигураций содержат доступные типы и вертикальный скролл',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свои Custom ECM-конфигурации ' +
          '("Add configuration", Cal ID F_SUPERDUTY_1112_67LCA) с меткой прогона — первая заменяет ' +
          '"AAT-REAL Custom ECM", остальные переполняют список; Cleanup удаляет их.',
      },
    ],
  },
  calId: CAL_ID,
  configPrefix: CONFIG_PREFIX,
  buildConfigName,
  /** Имя профиля шага 2 с меткой прогона; профиль не создаётся. */
  get profileName(): string {
    return createRunName('AA-900411 profile');
  },
  csv: { name: 'aa900411-ecm-custom.csv', text: ECM_CUSTOM_CSV },
  /** Конфигурации кейса, названные в Test Data; Custom — своя конфигурация вместо "AAT-REAL Custom ECM". */
  defaultConfig: { name: 'Ford 2011-2012 6.7L PK/CC - Engine_081423', type: 'Default' },
  extendedConfig: { name: 'AAT-REAL Extended ECM', type: 'Extended' },
  customType: 'Custom',
  noConfiguration: 'No configuration',
  /**
   * Высота списка фиксирована (400 px), строка — 40 px: переполнение начинается с 11 строк.
   * Подготовка добивает список до 12 строк, чтобы одна чужая удалённая конфигурация не снимала переполнение.
   */
  minListRows: 12,
  /** Строк списка помимо конфигураций из myEcuMapConfigs: "No configuration" и Default. */
  fixedListRows: 2,
  createOption: 'Create ECU Profile',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    configurations: '/wp/ecuMapConfigs',
    /**
     * Формирует адрес страницы конфигурации.
     * @param id Идентификатор конфигурации.
     * @returns Путь страницы INFO конфигурации.
     */
    buildConfigInfo: (id: number) => `/wp/ecuMapConfigs/${id}/info`,
  },
  api: {
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    sourceLookup: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
    configurations: '/api/ecuMapConfigs',
    validateCsv: '/api/ecuMapConfigs/validateFile',
  },
  options: { delete: 'Delete' },
  /** Сколько раз нажимать "Next", если стенд потерял нажатие. */
  nextAttempts: 3,
  nextWaitMs: 10000,
  fileTransferTimeoutMs: 150000,
  listTimeoutMs: 60000,
  /** Создание до десятка конфигураций визардом, передача файла и уборка. */
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noConfiguration: '1.1 В списке доступна опция "No configuration".',
    defaultConfig:
      '1.1 В списке доступна Default-конфигурация "Ford 2011-2012 6.7L PK/CC - Engine_081423".',
    extendedConfig: '1.1 В списке доступна Extended-конфигурация "AAT-REAL Extended ECM".',
    customConfig:
      '1.1 В списке доступна Custom-конфигурация кейса (вместо отсутствующей "AAT-REAL Custom ECM").',
    names: '1.2 У каждой конфигурации отображается её имя.',
    scrollbar: '2.1 В списке присутствует вертикальный скролл.',
    hiddenBefore: '2.1 До прокрутки часть конфигураций скрыта за нижней границей списка.',
    scrolled: '2.1 Список прокрутился по вертикали.',
    revealed: '2.1 После прокрутки видны ранее скрытые конфигурации.',
  },
};

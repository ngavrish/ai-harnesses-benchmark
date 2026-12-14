import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900442-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Минимальный CSV Extended-конфигурации TCM: заголовок, две строки категорий и один параметр N по адресу 0X1000.
 */
const TCM_EXTENDED_CSV = [
  'Unique ID,Address,NAME,DESC,UNITS,Type,Elements,Size,Endian,Signed,Math,Adder,Precision,MIN,MAX,LEVEL,AXIS,CATEGORY 1,CATEGORY 2,CATEGORY 3,MANUAL DATA',
  'FFFF,0x0000,AA900442 TCM maps,,0,C,0,0,0,0,0,0,0,0,0,0,0,F1,0,0,',
  'FFFF,0x0000,AA900442 parameters,,0,C,0,0,0,0,0,0,0,0,0,0,0,F2,0,0,',
  'C900,0X1000,AA900442 Parameter 1,,PCI,N,1,2,LSB,S,1,0,0,0,4000,1,,F1,F2,,',
].join('\n');

/** Данные кейса AA-900442-001: два не-OEM модуля дают две строки "Proprietary" и два типа конфигураций. */
export const ECU_PROFILE_PROPRIETARY = {
  caseId: CASE_ID,
  title: 'Два не-OEM модуля дают две строки "Proprietary" и два типа конфигураций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Имя профиля "AA-900442 profile" с меткой прогона, чтобы параллельные варианты не пересекались. */
  get profileName(): string {
    return `AA-900442 profile ${readRunTag()}`;
  },
  /** Имя TCM Extended-конфигурации, создаваемой в Preconditions, с меткой прогона. */
  get configurationName(): string {
    return `AA-900442 TCM Extended ${readRunTag()}`;
  },
  files: {
    ecm: {
      name: 'F1112C67E.bin',
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
      badge: /^\s*ECM\s*$/,
    },
    tcm: {
      name: 'F1112C67T.bin',
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
      badge: /^\s*TCM\s*$/,
    },
  },
  csv: { name: 'aa900442-tcm-extended.csv', text: TCM_EXTENDED_CSV },
  oemNo: /^\s*No\s*$/,
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  info: {
    profileType: 'Profile type',
    proprietary: /^\s*Proprietary\s*$/,
    ecmConfigurationType: 'ECM configuration type',
    tcmConfigurationType: 'TCM configuration type',
    ecmConfiguration: /^\s*Default\s*$/,
    tcmConfiguration: /^\s*Extended\s*$/,
  },
  options: { openInEditor: 'Open in Editor', delete: 'Delete' },
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  editor: {
    /** Отображаемый (innerText) заголовок; заглавные буквы рисует CSS. */
    title: 'ECU EDITOR',
    titleSource: /^\s*ecu editor\s*$/i,
    placeholder: 'To start editing, choose a map on the left',
    /** "Правый верхний угол": левая граница имени правее середины окна, верх выше этой отметки. */
    topAreaPx: 100,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    editor: '/wp/ecueditor/',
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    configurations: '/api/ecuMapConfigs',
    configurationLookup: '/api/ecuMapConfigs?take=100&skip=0',
    validateCsv: '/api/ecuMapConfigs/validateFile',
  },
  /** Задержка app-button: клик по только что показанной кнопке в течение этого времени теряется. */
  buttonClickDelayMs: 300,
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  listTimeoutMs: 60000,
  /** Редактор загружает профиль дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmCorrections: '1.1 Для ECM автоматически включён "Perform file corrections".',
    tcmCorrections: '2.1 Для TCM автоматически включён "Perform file corrections".',
    profileType:
      '9.1 На "INFO" в "Profile type" отображаются две строки "Proprietary" с плашками "ECM" и "TCM".',
    configurationTypes:
      '9.2 "ECM configuration type" отображает "Default", а "TCM configuration type" — "Extended".',
    menuOption: '10.1 В дропдауне присутствует опция "Open in Editor".',
    editorOpened:
      '11.1 В новой вкладке открыт "ECU EDITOR" с именем профиля в правом верхнем углу и плейсхолдером "To start editing, choose a map on the left".',
  },
};

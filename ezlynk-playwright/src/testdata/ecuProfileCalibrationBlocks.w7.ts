import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900345-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900345-001: блоки калибровочных файлов соответствуют модулям и типу ECU-профиля. */
export const ECU_PROFILE_CALIBRATION_BLOCKS = {
  caseId: CASE_ID,
  title: 'Блоки калибровочных файлов соответствуют модулям и типу ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общие профили техника A на PUBLIC корня Cal ID: только читаются. */
  ecmOnlyProfileName: 'AAT-REAL ECM only',
  ecmTcmProfileName: 'AAT-REAL ECMTCM 1',
  ecmOnlyFileName: 'F1112C67E.bin',
  /** Имя профиля "AA-900345 TCM only" с меткой прогона. */
  get tcmOnlyProfileName(): string {
    return createRunName('AA-900345 TCM only');
  },
  /** Имя профиля "AA-900345 OEM" с меткой прогона. */
  get oemProfileName(): string {
    return createRunName('AA-900345 OEM');
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  modules: {
    ecm: {
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      binaryType: /^\s*ECM binary type\s*$/,
      binaryFile: /^\s*ECM binary file\s*$/,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
    },
    tcm: {
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      binaryType: /^\s*TCM binary type\s*$/,
      binaryFile: /^\s*TCM binary file\s*$/,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
    },
  },
  fileCorrections: /^\s*Perform file corrections\s*$/,
  downloadLink: /^\s*Download\s*$/,
  proprietary: /^\s*Proprietary\s*$/,
  proprietaryOem: 'Proprietary / OEM',
  binariesTab: /^\s*binaries & configurations\s*$/i,
  newButton: /^\s*New\s*$/,
  createProfileOption: 'Create ECU Profile',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  oemNo: /^\s*No\s*$/,
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    afterUpload: /^\s*4\. (Select configuration|Add details)\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*\d\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка папки по имени по убыванию: "AAT-REAL …" стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Ответы стенда на запросы, которые отправляет само приложение. */
  api: {
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  listTimeoutMs: 60000,
  /** Сколько ждать загрузки страницы профиля при уборке. */
  appLoadTimeoutMs: 120000,
  /** Таблица папки грузится порциями по 15 строк: сколько порций догружать прокруткой. */
  maxListPortions: 15,
  /** Сколько ждать новой порции строк после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если строки нет. */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой таблицы. */
  wheelPx: 2000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmOnlyBlock:
      '1.1 Отображается блок "ECM CALIBRATION FILE" с "ECM binary type" = "Proprietary", именем "F1112C67E.bin" в "ECM binary file", чекбоксом "Perform file corrections" и ссылкой "Download".',
    ecmOnlyNoTcm: '1.2 Блок "TCM CALIBRATION FILE" не отображается.',
    tcmOnlyBlock:
      '2.1 Отображается блок "TCM CALIBRATION FILE" с "TCM binary type" = "Proprietary", записанным именем TCM-файла в "TCM binary file", чекбоксом "Perform file corrections" и ссылкой "Download".',
    tcmOnlyNoEcm: '2.2 Блок "ECM CALIBRATION FILE" не отображается.',
    bothBlocks:
      '3.1 Отображаются оба блока: в "ECM binary file" — записанное имя ECM-файла, в "TCM binary file" — записанное имя TCM-файла профиля "AAT-REAL ECMTCM 1"; в каждом блоке есть чекбокс "Perform file corrections" и ссылка "Download".',
    oemType: '4.1 В каждом имеющемся блоке binary type содержит "Proprietary / OEM".',
  },
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900412-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900412-001: выбор OEM задаёт начальное состояние "Perform file corrections". */
export const ECU_PROFILE_OEM_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'Выбор OEM задаёт начальное состояние "Perform file corrections"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя профиля в визарде (профиль не создаётся) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900412 profile');
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  files: {
    ecm: {
      name: 'F1112C67E.bin',
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
    },
    tcm: {
      name: 'F1112C67T.bin',
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
    },
  },
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  publicTab: /^\s*public\b/i,
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
  },
  routes: {
    /** Таблица всех Cal ID вкладки PUBLIC раздела ECU Profiles. */
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Папка Cal ID по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Запросы, которые отправляет само приложение при действиях в UI: тест только ждёт их ответы. */
  api: {
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Скачивание и проверка файлов на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  /** Сколько ждать новой порции строк таблицы после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько порций таблицы догружать в поисках строки. */
  maxListPortions: 15,
  /** Сколько раз открывать папку заново, если порция оборвалась и строки нет. */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой таблицы. */
  wheelPx: 2000,
  /** Сколько раз повторять скачивание, если стенд ответил окном "REQUEST NOT COMPLETED". */
  downloadAttempts: 3,
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmYes:
      '1.1 До выбора ни в одном блоке значение "Is this file OEM?" не выбрано и "Perform file corrections" выключен; после выбора для ECM выбран "Yes", "Perform file corrections" остаётся выключенным.',
    tcmNo: '2.1 Для TCM выбран "No"; "Perform file corrections" автоматически включается.',
  },
};

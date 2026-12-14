import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900425-001';
const SUPERDUTY = 'F_SUPERDUTY_1112_67LCA';
/**
 * Cal ID с FileUploadType = 1 для визарда E. На стенде R672350BCA имеет FileUploadType = 0, а R672350BTR —
 * FileUploadType = 1 с Default ECM/TCM и принимает ECM-файл "AAT-REAL RAM 4MB" (отличие подготовки, README).
 */
const RAM_FUT1 = 'R672350BTR';

/** Модуль BIN-файла. */
type Module = 'ecm' | 'tcm';

/** Ответ "Is this file OEM?". */
type OemAnswer = 'no' | 'yes';

/** Скачиваемый файл кейса. */
type SourceFileKey = 'superdutyEcm' | 'superdutyTcm' | 'ramEcm';

/** Загрузка файла в визард на шаге "3. Upload binary files". */
type WizardUpload = { module: Module; file: SourceFileKey; oem: OemAnswer };

/** Визард кейса: вкладка, Cal ID, загрузки и ожидаемые списки шага 4. */
type WizardCase = {
  key: 'A' | 'B' | 'C' | 'D' | 'E';
  calId: string;
  /** Открыть из папки Cal ID через "New" → "Create ECU Profile" (у Cal ID нет строки в таблице PUBLIC). */
  fromFolder: boolean;
  uploads: WizardUpload[];
  lists: Module[];
  expected: string;
};

/** Данные кейса AA-900425-001: набор списков конфигураций зависит от FileUploadType, файлов и OEM. */
export const ECU_PROFILE_CONFIG_LISTS = {
  caseId: CASE_ID,
  title: 'Набор списков конфигураций зависит от FileUploadType, файлов и OEM',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /**
   * Имя профиля на шаге 2 визарда с меткой прогона; профиль не создаётся.
   * @param key Буква визарда.
   * @returns Имя с меткой прогона.
   */
  createProfileName(key: string): string {
    return createRunName(`AA-900425 ${key}`);
  },
  sources: {
    superdutyEcm: {
      calId: SUPERDUTY,
      profileName: 'AAT-REAL ECMTCM 1',
      block: /^\s*ECM calibration file\s*$/i,
      name: 'F1112C67E.bin',
    },
    superdutyTcm: {
      calId: SUPERDUTY,
      profileName: 'AAT-REAL ECMTCM 1',
      block: /^\s*TCM calibration file\s*$/i,
      name: 'F1112C67T.bin',
    },
    ramEcm: {
      calId: 'R672350BCA',
      profileName: 'AAT-REAL RAM 4MB',
      block: /^\s*ECM calibration file\s*$/i,
      name: 'R672350BCA.bin',
    },
  },
  /**
   * Проверка BIN-файла: при FileUploadType = 0 — ValidateEcmFile/ValidateTcmFile,
   * при FileUploadType = 1 — ValidateGenericFile.
   */
  validatePath: /^\/api\/File\/Validate(Ecm|Tcm|Generic)File$/,
  wizards: [
    {
      key: 'A',
      calId: SUPERDUTY,
      fromFolder: false,
      uploads: [
        { module: 'ecm', file: 'superdutyEcm', oem: 'no' },
        { module: 'tcm', file: 'superdutyTcm', oem: 'no' },
      ],
      lists: ['ecm', 'tcm'],
      expected:
        '1.1 На шаге "4. Select configuration" отображаются "ECM CONFIGURATION" и "TCM CONFIGURATION".',
    },
    {
      key: 'B',
      calId: SUPERDUTY,
      fromFolder: false,
      uploads: [{ module: 'ecm', file: 'superdutyEcm', oem: 'no' }],
      lists: ['ecm'],
      expected: '3.1 При загруженном только ECM отображается только "ECM CONFIGURATION".',
    },
    {
      key: 'C',
      calId: SUPERDUTY,
      fromFolder: false,
      uploads: [{ module: 'tcm', file: 'superdutyTcm', oem: 'no' }],
      lists: ['tcm'],
      expected: '5.1 При загруженном только TCM отображается только "TCM CONFIGURATION".',
    },
    {
      key: 'D',
      calId: SUPERDUTY,
      fromFolder: false,
      uploads: [
        { module: 'ecm', file: 'superdutyEcm', oem: 'no' },
        { module: 'tcm', file: 'superdutyTcm', oem: 'yes' },
      ],
      lists: ['ecm'],
      expected:
        '7.1 Для ECM с "No" отображается "ECM CONFIGURATION"; для TCM с "Yes" список "TCM CONFIGURATION" отсутствует.',
    },
    {
      key: 'E',
      calId: RAM_FUT1,
      fromFolder: true,
      uploads: [{ module: 'ecm', file: 'ramEcm', oem: 'no' }],
      lists: ['ecm', 'tcm'],
      expected:
        '9.1 При FileUploadType = 1 и выбранном для ECM значении "No" на шаге "4. Select configuration" отображаются оба списка: "ECM CONFIGURATION" и "TCM CONFIGURATION".',
    },
  ] as WizardCase[],
  modules: ['ecm', 'tcm'] as Module[],
  /** Заголовки списков шага 4: DOM-текст "ECM Configurations", заглавные рисует CSS. */
  listTitles: {
    ecm: /^\s*ECM\s+Configurations?\s*$/i,
    tcm: /^\s*TCM\s+Configurations?\s*$/i,
  },
  /** Заголовки блоков загрузки шага "3. Upload binary files". */
  uploadBlocks: {
    ecm: /^\s*ECM binary file\s*$/i,
    tcm: /^\s*TCM binary file\s*$/i,
  },
  /** Бейджи модулей в шапке списков шага "4. Select configuration". */
  listBadges: {
    ecm: /^\s*ECM\s*$/,
    tcm: /^\s*TCM\s*$/,
  },
  /** Варианты "Is this file OEM?". */
  oemAnswers: {
    no: /^\s*No\s*$/,
    yes: /^\s*Yes\s*$/,
  },
  newButtonText: /New/,
  createProfileOption: 'Create ECU Profile',
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
  },
  routes: {
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: '/wp/ecuProfile/list/public/',
  },
  api: {
    publicRoot: '/api/ECUProfile/list/public',
    publicFolder: '/api/ECUProfile/list/public/',
    /** Конфигурации Cal ID, которые приложение запрашивает для визарда: /api/calIds/<Cal ID>/myEcuMapConfigs. */
    calIds: '/api/calIds/',
    myEcuMapConfigs: '/myEcuMapConfigs',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Строка профиля в списке папки Cal ID и префикс id в её test-id. */
  profileRowSelector: 'app-table-body-row[test-id^="ecu_profile_id_"]',
  profileRowIdPrefix: 'ecu_profile_id_',
  /** Сколько раз открывать папку заново, если строка профиля не догрузилась. */
  folderOpenAttempts: 2,
  /** Задержка, в течение которой клик по только что показанной app-button теряется. */
  buttonClickDelayMs: 300,
  /** Скачивание и проверка файлов на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  listTimeoutMs: 60000,
  /** Попытки открыть визард, если клик по кнопке потерян, и ожидание визарда после клика. */
  openWizardAttempts: 3,
  wizardOpenTimeoutMs: 10000,
  testTimeoutMs: 900000,
};

export type { Module, OemAnswer, SourceFileKey, WizardCase, WizardUpload };

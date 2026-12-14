import { createRunName } from './runData.js';

const CASE_ID = 'AA-900347-001';
const SD_CAL_ID = 'F_SUPERDUTY_1112_67LCA';
/** Cal ID R672350BCA на стенде с FileUploadType=0; R672350BCA.bin принимает Cal ID R672350BTR с FileUploadType=1. */
const RAM_CAL_ID = 'R672350BTR';

/** Номер повтора теста: метка прогона одна на воркер, а stable гоняет повторы в одном воркере. */
const repeat = { index: 0 };

/** Модуль ECU-профиля. */
export type ConfigModule = 'ECM' | 'TCM';

/** BIN-файл, скачиваемый с общего профиля стенда (только чтение). */
export type SourceFile = {
  /** Имя файла при загрузке в визард. */
  name: string;
  /** Общий профиль стенда — источник файла. */
  profileId: number;
  /** Cal ID общего профиля. */
  calId: string;
  /** Модуль блока "ECM/TCM CALIBRATION FILE". */
  module: ConfigModule;
};

const FILES = {
  sdEcm: { name: 'F1112C67E.bin', profileId: 38298, calId: SD_CAL_ID, module: 'ECM' },
  sdTcm: { name: 'F1112C67T.bin', profileId: 38298, calId: SD_CAL_ID, module: 'TCM' },
  ramEcm: { name: 'R672350BCA.bin', profileId: 38295, calId: 'R672350BCA', module: 'ECM' },
} satisfies Record<string, SourceFile>;

/** Ключ файла кейса. */
export type FileKey = keyof typeof FILES;

/** Профиль кейса, создаваемый техником A визардом "Create ECU Profile". */
export type CaseProfile = {
  /** Короткая метка профиля в имени. */
  label: string;
  calId: string;
  files: FileKey[];
  /** Ответ на "Is this file OEM?". */
  isOem: boolean;
  /** Суффикс test-id выбранной строки по спискам модулей шага "4. Select configuration". */
  configs: string[];
};

const PROFILES = {
  ecm: {
    label: 'ECM',
    calId: SD_CAL_ID,
    files: ['sdEcm'],
    isOem: false,
    configs: ['_default-config'],
  },
  ecmTcm: {
    label: 'ECMTCM',
    calId: SD_CAL_ID,
    files: ['sdEcm', 'sdTcm'],
    isOem: false,
    configs: ['_default-config', '_default-config'],
  },
  ramEcm: {
    label: 'RAM ECM',
    calId: RAM_CAL_ID,
    files: ['ramEcm'],
    isOem: false,
    configs: ['_default-config', '_default-config'],
  },
  noConfig: {
    label: 'noconfig',
    calId: SD_CAL_ID,
    files: ['sdEcm'],
    isOem: false,
    configs: ['_no-config'],
  },
  oem: { label: 'OEM', calId: SD_CAL_ID, files: ['sdEcm'], isOem: true, configs: [] },
} satisfies Record<string, CaseProfile>;

/** Ключ профиля кейса. */
export type ProfileKey = keyof typeof PROFILES;

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900347-001: блок "PROFILE CONFIGURATION" учитывает владельца, редактируемость и модули. */
export const ECU_PROFILE_CONFIGURATION_BLOCK = {
  caseId: CASE_ID,
  title: 'Блок "PROFILE CONFIGURATION" учитывает владельца, редактируемость и модули профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  repeat,
  files: FILES,
  profiles: PROFILES,
  /** Порядок создания профилей кейса в Preconditions. */
  creationOrder: ['ecm', 'ecmTcm', 'ramEcm', 'noConfig', 'oem'] as ProfileKey[],
  /** Профиль техника B, расшаренный технику A; только чтение. */
  otherOwnerProfile: { id: 38308, calId: SD_CAL_ID, name: 'AAT-REAL B rated' },
  /**
   * Строит имя профиля кейса с номером повтора и меткой прогона.
   * @param key Ключ профиля кейса.
   * @returns Имя профиля, например "AA-900347 ECM r0 speckit-w6-…".
   */
  buildProfileName: (key: ProfileKey): string =>
    createRunName(`AA-900347 ${PROFILES[key].label} r${repeat.index}`),
  /** Пароль подтверждения скачивания BIN — пароль техника A {{TECH_A_PASSWORD}} из окружения. */
  get downloadPassword(): string {
    return readEnv('TECH_A_PASSWORD');
  },
  panelTitle: /^\s*PROFILE CONFIGURATION\s*$/i,
  fieldLabels: {
    ECM: /^\s*ECM configuration\s*$/,
    TCM: /^\s*TCM configuration\s*$/,
  } satisfies Record<ConfigModule, RegExp>,
  configTypes: /^\s*(Default|Custom|Extended)\s*$/,
  noConfiguration: /^\s*No configuration\s*$/,
  calibrationBlocks: {
    ECM: /^\s*ECM calibration file\s*$/i,
    TCM: /^\s*TCM calibration file\s*$/i,
  } satisfies Record<ConfigModule, RegExp>,
  uploadBlocks: {
    ECM: /^\s*ECM binary file\s*$/i,
    TCM: /^\s*TCM binary file\s*$/i,
  } satisfies Record<ConfigModule, RegExp>,
  menu: {
    createProfile: 'Create ECU Profile',
    switchConfiguration: 'Switch configuration',
    delete: 'Delete',
  },
  buttons: { next: 'Next', create: 'Create', delete: 'Delete' },
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  creationTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*[45]\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  noConfigSuffix: '_no-config',
  routes: {
    /**
     * Формирует путь корня Cal ID на вкладке PUBLIC или DRAFT.
     * @param folder Вкладка раздела ECU Profiles.
     * @param calId Cal ID.
     * @returns Путь страницы.
     */
    buildRoot: (folder: 'public' | 'draft', calId: string): string =>
      `/wp/ecuProfile/list/${folder}/${calId}`,
    /**
     * Формирует путь вкладки профиля.
     * @param folder Вкладка раздела ECU Profiles.
     * @param calId Cal ID профиля.
     * @param id Идентификатор профиля.
     * @param tab Вкладка профиля.
     * @returns Путь страницы.
     */
    buildProfileTab: (
      folder: 'public' | 'draft',
      calId: string,
      id: number,
      tab: 'info' | 'files',
    ): string => `/wp/ecuProfile/list/${folder}/${calId}/profile/${id}/${tab}`,
  },
  api: {
    /**
     * Формирует путь списка корня Cal ID (полный список, по умолчанию стенд отдаёт 15 строк).
     * @param folder Вкладка раздела ECU Profiles.
     * @param calId Cal ID.
     * @returns Путь API с параметрами.
     */
    buildList: (folder: 'public' | 'draft', calId: string): string =>
      `/api/ECUProfile/list/${folder}/${calId}?sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0`,
    /**
     * Формирует путь профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API.
     */
    buildProfile: (id: number): string => `/api/ECUProfile/${id}`,
    /**
     * Формирует путь конфигураций Cal ID, которые грузит шаг 1 визарда.
     * @param calId Cal ID.
     * @returns Путь API.
     */
    buildMapConfigs: (calId: string): string => `/api/calIds/${calId}/myEcuMapConfigs`,
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  apiTimeoutMs: 90000,
  /** Скачивание и проверка BIN-файла на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  /** Сколько ждать следующего шага визарда после нажатия, прежде чем нажать снова. */
  stepWaitMs: 15000,
  stepClickAttempts: 3,
  testTimeoutMs: 1200000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmField:
      '1.1 Блок "PROFILE CONFIGURATION" содержит поле "ECM configuration" или "TCM configuration" согласно модулю профиля.',
    nameAndType:
      '1.2 Поле содержит имя конфигурации и плашку "Default", "Custom" или "Extended" согласно данным.',
    bothFields: '2.1 Отображаются поля "ECM configuration" и "TCM configuration".',
    ramBothFields:
      '3.1 Несмотря на единственный ECM-модуль, отображаются поля "ECM configuration" и "TCM configuration".',
    noConfiguration: '4.1 Для модуля без конфигурации отображается "No configuration".',
    switchOption: '5.1 Дропдаун содержит кнопку "Switch configuration".',
    hidden: '6.1 Блок "PROFILE CONFIGURATION" не отображается.',
  },
};

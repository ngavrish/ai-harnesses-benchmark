import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901193-001';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';
/** Cal ID config_1: R672350BCA.bin стенд принимает для R672350BTR (Ram 2013-2018 6.7L, FUT1). */
const CAL_ID = 'R672350BTR';
/** Базовое имя своей default-конфигурации config_1; полное имя получает метку прогона. */
const CONFIGURATION_BASE_NAME = 'AA-901193 config_1';
/** Мапа, которую переименовывает файл замены. */
const RENAMED_MAP = 'Main quantity EOM0';
const RENAMED_MAP_SUFFIX = ' replace';

/** Учётная запись участника кейса: переменные окружения логина и пароля. */
export type CaseAccount = { emailVar: string; passwordVar: string; name: string };

/** Актёр, у которого проверяются мапы: profile_1 и копия у техника A, шара у техника B. */
export type MapActor = 'profile' | 'copy' | 'share';

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
export function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в RegExp.
 */
function formatPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Данные кейса AA-901193-001: замена default-конфигурации администратором создаёт оверрайды profile_1,
 * его копии и шары и сохраняет техникам доступ ко всем мапам.
 */
export const ADMIN_REPLACE_OVERRIDES_MAPS = {
  caseId: CASE_ID,
  title:
    'Замена конфигурации администратором создаёт оверрайды и сохраняет доступ техников ко всем мапам профиля, копий и шар @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  configurationBaseName: CONFIGURATION_BASE_NAME,
  /** Имя config_1 (вместо "AAT-PREP SD ECM config_1", которой на стенде нет). */
  get configurationName(): string {
    return createRunName(CONFIGURATION_BASE_NAME);
  },
  /** Имя исходного CSV config_1. */
  get originalFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)}.csv`;
  },
  /** Имя CSV замены (аналог "AAT-PREP SD ECM config_1 replace.csv"). */
  get replaceFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)} replace.csv`;
  },
  /** Имя profile_1 техника A. */
  get profileName(): string {
    return createRunName('AA-901193 profile_1');
  },
  /** Имя обычной копии profile_1. */
  get copyName(): string {
    return createRunName('AA-901193 copy');
  },
  renamedMap: RENAMED_MAP,
  /** Новое имя мапы в файле замены. */
  renamedMapNew: `${RENAMED_MAP}${RENAMED_MAP_SUFFIX}`,
  /** Строка мапы в CSV: "<Unique ID>,<Address>,Main quantity EOM0,". */
  renamedMapLine: new RegExp(`^([0-9A-F]+,0X[0-9A-F]+,)${formatPattern(RENAMED_MAP)},`, 'mi'),
  /** Общая default-конфигурация Cal ID: тест скачивает её CSV и возвращает ей Cal ID в Cleanup. */
  sourceConfigurationName: 'Ram 2013-2018 6.7L Pickup 68RFE/G56/Aisin - Engine_072222',
  /**
   * Строит путь страницы конфигурации администратора.
   * @param id Идентификатор конфигурации.
   * @returns Путь страницы.
   */
  buildConfigurationRoute: (id: number): string => `${CONFIGURATIONS_ROUTE}/item/${id}`,
  /** Общий public-профиль техника A с R672350BCA.bin: источник BIN-файла, только чтение. */
  binSource: {
    profileId: 38295,
    calId: 'R672350BCA',
    fileName: 'R672350BCA.bin',
  },
  accounts: {
    admin: { emailVar: 'ADMIN_EMAIL', passwordVar: 'ADMIN_PASSWORD', name: 'ADMIN' },
    techA: { emailVar: 'TECH_A_EMAIL', passwordVar: 'TECH_A_PASSWORD', name: 'TECH_A' },
    techB: { emailVar: 'TECH_B_EMAIL', passwordVar: 'TECH_B_PASSWORD', name: 'TECH_B' },
  } satisfies Record<string, CaseAccount>,
  texts: {
    addConfiguration: /^\s*Add new configuration\s*$/,
    download: /^\s*Download\s*$/,
    ecmFile: /^\s*ECM file\s*$/i,
    replaceOption: /^\s*Replace configuration\s*$/,
    deleteConfigurationOption: /^\s*Delete configuration\s*$/,
    relinkYes: /^\s*Yes\s*$/,
    oemNo: /^\s*No\s*$/,
    reparseSuccess: /^\s*ECU Profile was updated successfully\s*$/,
    configPanel: /^\s*PROFILE CONFIGURATION\s*$/i,
    ecmField: /^\s*ECM configuration\s*$/,
  },
  menu: {
    createProfile: 'Create ECU Profile',
    copy: 'Copy',
    share: 'Share with technician',
    delete: 'Delete',
  },
  buttons: { next: 'Next', create: 'Create', share: 'Share', delete: 'Delete', ok: 'OK' },
  creationSteps: {
    name: /^\s*1\. Enter configuration name\s*$/i,
    upload: /^\s*2\. Upload configuration file\s*$/i,
    link: /^\s*3\. Link Cal IDs\s*$/i,
    privateNotes: /^\s*4\. Add private notes\s*$/i,
    releaseNotes: /^\s*5\. Release notes\s*$/i,
    baselines: /^\s*6\. Baseline processing details\s*$/i,
    confirm: /^\s*7\. Confirm update\s*$/i,
  },
  replaceSteps: {
    replace: /^\s*1\. Replace configuration\s*$/i,
    adjust: /^\s*2\. Adjust configuration info\s*$/i,
    releaseNotes: /^\s*3\. Release notes\s*$/i,
    baselines: /^\s*4\. Baseline processing details\s*$/i,
    confirm: /^\s*5\. Confirm update\s*$/i,
  },
  linkSteps: {
    link: /^\s*1\. Link Cal IDs\s*$/i,
    baselines: /^\s*2\. Baseline processing details\s*$/i,
    confirm: /^\s*3\. Confirm update\s*$/i,
  },
  profileSteps: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  selectors: {
    wizardStep: 'app-modal-wizard-step:not(.hidden-step)',
    copyModal: 'app-copy-ecu-profile-modal',
    infoModal: 'app-info-modal',
    deleteModal: 'app-delete-ecu-item-modal',
    shareEmailInput: 'input[placeholder="Enter technician email"]',
    mapTitles: '[id^="main_menu_"][id$="_title"]',
    reparseHeader: '.reparse-modal-header',
    reparseSuccess: '.reparse-modal-body-success',
    reparseFailed: '.reparse-modal-body-failed',
    noConfigSuffix: '_no-config',
    defaultConfigSuffix: '_default-config',
  },
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    /** Страница конфигурации, открытая из списка: id — в адресе. */
    configurationItem: /\/configurations\/item\/(\d+)/,
    onboarding: '/wp/onboarding',
    /**
     * Строит путь корня Cal ID на вкладке PUBLIC или DRAFT.
     * @param folder Вкладка раздела ECU Profiles.
     * @param calId Cal ID.
     * @returns Путь страницы.
     */
    buildRoot: (folder: 'public' | 'draft', calId: string): string =>
      `/wp/ecuProfile/list/${folder}/${calId}`,
    /**
     * Строит путь вкладки профиля.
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
    /**
     * Строит путь ECU Editor профиля.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildEditor: (id: number): string => `/wp/ecueditor/${id}`,
  },
  api: {
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    createConfiguration: '/api/admin/ECUProfile/Configuration',
    replace: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/replace$/,
    editLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
    deleteConfiguration: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+$/,
    /** Запрос порции списка раздела ECU Profiles, который отправляет приложение. */
    listPattern: /\/api\/ecuprofile\/list\//i,
    /**
     * Строит путь профиля (приложение запрашивает его при открытии вкладок профиля).
     * @param id Идентификатор профиля.
     * @returns Путь API.
     */
    buildProfile: (id: number): string => `/api/ECUProfile/${id}`,
    /**
     * Строит путь конфигураций Cal ID, которые грузит шаг 1 визарда создания профиля.
     * @param calId Cal ID.
     * @returns Путь API.
     */
    buildMapConfigs: (calId: string): string => `/api/calIds/${calId}/myEcuMapConfigs`,
    createProfile: '/api/ECUProfile',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    share: '/api/ecuProfileSharing/share',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Задержка app-button: клик раньше неё после появления кнопки стенд молча отбрасывает. */
  buttonClickDelayMs: 400,
  loadTimeoutMs: 90000,
  /** Создание и замена конфигурации, копирование профиля — до нескольких минут. */
  slowApiTimeoutMs: 240000,
  fileTransferTimeoutMs: 150000,
  /** Репарс профиля в ECU Editor ("Applying latest updates"). */
  reparseTimeoutMs: 240000,
  /** Сколько ждать следующего шага визарда после нажатия, прежде чем нажать снова. */
  stepWaitMs: 15000,
  stepClickAttempts: 3,
  /** Сколько раз открывать вкладку профиля, если тело ответа приложения не прочиталось. */
  profileLoadAttempts: 3,
  /** Сколько ждать тела ответа профиля, который получило приложение. */
  responseBodyTimeoutMs: 30000,
  /** Сколько своих строк config_1 без Cal ID удалить в Cleanup (замена оставляет одну). */
  configurationDeleteAttempts: 3,
  /** Сортировка корня Cal ID при поиске своей строки: по имени по убыванию. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  testTimeoutMs: 1800000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Replace configuration".',
    overrides: '6.1 Для profile_1, каждой обычной копии и каждой шары создаются оверрайды.',
    reparsed:
      '7.1 Каждый затронутый профиль открывается в ECU Editor после репарса без сообщения об ошибке.',
    maps: '8.1 После репарса техники видят все мапы из ожидаемого набора для profile_1, его копий и шар.',
  },
};

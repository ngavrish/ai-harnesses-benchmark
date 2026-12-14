import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900681-001';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';
const CAL_ID = 'R672350BCA';
/** Базовое имя своей конфигурации; полное имя получает метку прогона. */
const CONFIGURATION_BASE_NAME = 'AA-900681 config_1';

/**
 * Данные кейса AA-900681-001: после замены администратором default-конфигурации profile_1 при открытии
 * в ECU Editor разбирается заново, а кнопка "Let's go!" открывает стартовую страницу редактора.
 */
export const REPARSE_LETS_GO_EDITOR = {
  caseId: CASE_ID,
  title: 'Кнопка "Let\'s go!" открывает стартовую страницу ECU Editor @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  configurationBaseName: CONFIGURATION_BASE_NAME,
  /** Имя своей default-конфигурации (вместо "AAT-PREP SD ECM config_1", которой на стенде нет). */
  get configurationName(): string {
    return createRunName(CONFIGURATION_BASE_NAME);
  },
  /** Имя исходного CSV своей конфигурации. */
  get originalFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)}.csv`;
  },
  /** Имя CSV замены (аналог "AAT-PREP SD ECM config_1 replace.csv"). */
  get replaceFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)} replace.csv`;
  },
  /** Имя profile_1 — DRAFT-профиля из ECM-файла "AAT-REAL RAM 4MB". */
  get profileName(): string {
    return createRunName('AA-900681 profile_1');
  },
  /** Имя ECM-файла profile_1 (аналог "AAT-PREP SD ECM.bin"). */
  get binaryFileName(): string {
    return `${createRunName('AA-900681 ECM')}.bin`;
  },
  /** Строка CSV, которую меняет файл замены: к описанию дописывается метка. */
  descLine: /^DESC,([^,\r\n]*)/m,
  descSuffix: ' replace',
  /** Общая default-конфигурация Cal ID R672350BCA: тест её только читает и возвращает ей Cal ID. */
  sourceConfiguration: {
    name: 'Ram 2013-2018 6.7L C&C Aisin - Engine_072222',
    /**
     * Строит путь страницы конфигурации администратора.
     * @param id Идентификатор конфигурации.
     * @returns Путь страницы конфигурации.
     */
    buildRoute: (id: number): string => `${CONFIGURATIONS_ROUTE}/item/${id}`,
  },
  /** Общий public-профиль техника A с R672350BCA.bin: источник ECM-файла profile_1, не меняется. */
  sourceProfile: {
    name: 'AAT-REAL RAM 4MB',
    filesRoute: `/wp/ecuProfile/list/public/${CAL_ID}/profile/38295/files`,
  },
  publicRoute: '/wp/ecuProfile/list/public',
  draftRoute: `/wp/ecuProfile/list/draft/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3`,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  oemNo: /^\s*No\s*$/,
  profileSteps: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  addButtonText: /^\s*Add new configuration\s*$/,
  downloadButtonText: /^\s*Download\s*$/,
  ecmFileRadio: /^\s*ECM file\s*$/i,
  replaceOption: /^\s*Replace configuration\s*$/,
  linkOption: /^\s*Link Cal IDs\s*$/,
  deleteConfigurationOption: /^\s*Delete configuration\s*$/,
  relinkYes: /^\s*Yes\s*$/,
  openInEditorOption: /^\s*Open in Editor\s*$/,
  deleteOption: /^\s*Delete\s*$/,
  deleteButton: /^\s*Delete\s*$/,
  letsGoButton: "Let's go!",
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
  selectors: {
    rowIdAttribute: 'test-id',
    reparseHeader: '.reparse-modal-header',
    reparseSuccess: '.reparse-modal-body-success',
    reparseFailed: '.reparse-modal-body-failed',
    mapTreeRoot: '.root-catalog .nav-menu-header',
    mapInvite: '.map-invite-container p.invite',
    /** Имя и Cal ID конфигурации в строке списка CONFIGURATIONS. */
    configurationName: '.configuration-list__name',
    configurationCalIds: '.configuration-list__calId',
    /** Поле "ECM configuration" блока "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS". */
    profileConfigPanel: 'app-container.container-ecu-profile-files > app-panel',
    profileConfigField: 'app-pair-group > app-pair',
  },
  profileConfigPanelTitle: /^\s*PROFILE CONFIGURATION\s*$/i,
  profileEcmConfigLabel: 'ECM configuration',
  rowIdPattern: /^ecu_profile_id_(\d+)$/,
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    configurationItem: /\/configurations\/item\/(\d+)/,
    editor: /\/wp\/ecueditor\/\d+/,
    /**
     * Строит путь вкладки своего профиля в папке Cal ID.
     * @param folder Вкладка раздела ECU Profiles.
     * @param id Идентификатор профиля.
     * @param tab Вкладка профиля.
     * @returns Путь вкладки профиля.
     */
    buildProfileTab: (folder: 'public' | 'draft', id: number, tab: 'info' | 'files'): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/${tab}`,
  },
  /** Догрузка списков прокруткой: число порций, колесо и ожидание новой порции. */
  maxListPortions: 15,
  listWheelPx: 2000,
  listPortionTimeoutMs: 12000,
  api: {
    list: '/api/admin/ECUProfile/Configuration/list',
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    create: '/api/admin/ECUProfile/Configuration',
    replace: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/replace$/,
    editLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
    deleteConfiguration: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+$/,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcmFile: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Задержка app-button: клик раньше неё после появления кнопки стенд молча отбрасывает. */
  buttonClickDelayMs: 400,
  loadTimeoutMs: 90000,
  /** Копирование профиля и замена конфигурации на стенде идут дольше двух минут. */
  slowApiTimeoutMs: 240000,
  /** Повторный разбор профиля в ECU Editor ("Applying latest updates") — около полуминуты. */
  reparseTimeoutMs: 180000,
  testTimeoutMs: 900000,
  /** Названия шагов проверки пункта 1.1 Expected results. */
  expected: {
    modalClosed: '1.1 Окно "ECU Profile was updated successfully" закрыто',
    editorUrl: '1.1 Открыт ECU Editor profile_1',
    mapTree: '1.1 На стартовой странице ECU Editor отображается дерево "ECM MAPS"',
  },
  updatedText: /^\s*ECU Profile was updated successfully\s*$/,
  mapTreeRootText: /^\s*ECM MAPS\s*$/,
  /** Приглашение стартовой страницы ECU Editor для DRAFT-профиля (в режиме редактирования). */
  mapInviteText: /^\s*To start editing, choose a map on the left\s*$/,
};

import { createRunName } from './runData.js';

const CASE_ID = 'AA-900680-001';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';
const CAL_ID = 'R672350BCA';
/** Базовое имя своей конфигурации; полное имя получает метку прогона. */
const CONFIGURATION_BASE_NAME = 'AA-900680 config_1';

/**
 * Данные кейса AA-900680-001: после замены администратором default-конфигурации профиль техника при
 * открытии в ECU Editor разбирается заново и показывает "ECU Profile was updated successfully".
 */
export const ADMIN_CONFIG_REPLACE_REPARSE = {
  caseId: CASE_ID,
  title:
    'После повторного разбора профиля с новой конфигурацией показывается окно "ECU Profile was updated successfully" @serial',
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
  /** Имя profile_1 — DRAFT-копии "AAT-REAL RAM 4MB". */
  get profileName(): string {
    return createRunName('AA-900680 profile_1');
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
  /** Общий public-профиль техника A с R672350BCA.bin: источник копии profile_1, не меняется. */
  sourceProfile: {
    id: 38295,
    name: 'AAT-REAL RAM 4MB',
    route: `/wp/ecuProfile/list/public/${CAL_ID}/profile/38295/info`,
  },
  draftRoute: `/wp/ecuProfile/list/draft/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3`,
  addButtonText: /^\s*Add new configuration\s*$/,
  downloadButtonText: /^\s*Download\s*$/,
  ecmFileRadio: /^\s*ECM file\s*$/i,
  replaceOption: /^\s*Replace configuration\s*$/,
  linkOption: /^\s*Link Cal IDs\s*$/,
  relinkYes: /^\s*Yes\s*$/,
  copyOption: /^\s*Copy\s*$/,
  openInEditorOption: /^\s*Open in Editor\s*$/,
  deleteOption: /^\s*Delete\s*$/,
  createButton: /^\s*Create\s*$/,
  deleteButton: /^\s*Delete\s*$/,
  letsGoButton: /^\s*Let's go!\s*$/,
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
    copyModal: 'app-copy-ecu-profile-modal',
    openInEditorChecked: 'app-check-box.open-in-editor .icon.checked',
    openInEditorIcon: 'app-check-box.open-in-editor .icon',
    rowIdAttribute: 'test-id',
    reparseHeader: '.reparse-modal-header',
    reparseSuccess: '.reparse-modal-body-success',
    reparseFailed: '.reparse-modal-body-failed',
  },
  rowIdPattern: /^ecu_profile_id_(\d+)$/,
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    configuration: /\/wp\/administration\/ecuProfile\/configurations\/item\/(\d+)$/,
    editor: /\/wp\/ecueditor\/\d+/,
  },
  api: {
    list: '/api/admin/ECUProfile/Configuration/list',
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    create: '/api/admin/ECUProfile/Configuration',
    replace: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/replace$/,
    editLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
    copyProfile: '/api/ECUProfile/Drafts',
    profile: '/api/ECUProfile/',
  },
  /** Задержка app-button: клик раньше неё после появления кнопки стенд молча отбрасывает. */
  buttonClickDelayMs: 400,
  loadTimeoutMs: 90000,
  /** Копирование профиля и замена конфигурации на стенде идут дольше двух минут. */
  slowApiTimeoutMs: 240000,
  /** Повторный разбор профиля в ECU Editor ("Applying latest updates") — около полуминуты. */
  reparseTimeoutMs: 180000,
  testTimeoutMs: 900000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    updated: '1.1 Отображается всплывающее окно "ECU Profile was updated successfully".',
  },
  updatedText: /^\s*ECU Profile was updated successfully\s*$/,
};

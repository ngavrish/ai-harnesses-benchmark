import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900529-001';

/**
 * Cal ID исходного профиля кейса. На стенде у R672350BCA ("AAT-REAL RAM 4MB") FileUploadType = 0, поэтому
 * свой исходный профиль с FileUploadType = 1 создаётся на R672350BTR из ECM-файла R672350BCA.bin
 * (отличие подготовки по README: Default ECM/TCM, TCM — "Ram 2013-2018 6.7L Pickup 68RFE - Transmission_032224").
 */
const TARGET_CAL_ID = 'R672350BTR';
const FILE_CAL_ID = 'R672350BCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900529-001: замена новым профилем только с ECM BIN-файлом при FileUploadType = 1. */
export const ECU_PROFILE_REPLACE_ECM_ONLY = {
  caseId: CASE_ID,
  title: 'FileUploadType=1 создаёт профиль только с ECM BIN-файлом',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  repeat,
  targetCalId: TARGET_CAL_ID,
  fileCalId: FILE_CAL_ID,
  fileProfileName: 'AAT-REAL RAM 4MB',
  fileName: 'R672350BCA.bin',
  /** Имя своего исходного профиля с меткой прогона и номером повтора. */
  get sourceName(): string {
    return createRunName(`AA-900529 source r${repeat.index}`);
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}}. */
  get testPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Суффикс имени нового профиля, который предзаполняет шаг "4. Adjust profile info": _YYYYMMDD_HHMM. */
  newNameSuffix: /_\d{8}_\d{4}$/,
  calibrationBlock: /^\s*ECM calibration file\s*$/i,
  uploadBlocks: {
    ecm: /^\s*ECM binary file\s*$/i,
    tcm: /^\s*TCM binary file\s*$/i,
  },
  configLists: {
    ecm: /^\s*ECM\s+Configurations\s*$/i,
    tcm: /^\s*TCM\s+Configurations\s*$/i,
  },
  tcmConfigName: 'Ram 2013-2018 6.7L Pickup 68RFE - Transmission_032224',
  oemNo: /^\s*No\s*$/,
  checkedClass: /\bchecked\b/,
  selectedConfigClass: /\bcheck\b/,
  options: { replace: 'Replace profile', delete: 'Delete', createProfile: 'Create ECU Profile' },
  newButtonText: /New/,
  profileTypeKey: /^\s*Profile type\s*$/,
  proprietary: /^\s*Proprietary\s*$/,
  ecmBadge: /^\s*ECM\s*$/,
  tcmBadge: /^\s*TCM\s*$/,
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
    createName: /^\s*2\. Enter ecu profile name\s*$/i,
    createUpload: /^\s*3\. Upload binary files\s*$/i,
    createConfiguration: /^\s*4\. Select configuration\s*$/i,
    createDetails: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  routes: {
    targetFolder: `/wp/ecuProfile/list/public/${TARGET_CAL_ID}`,
    targetDraftFolder: `/wp/ecuProfile/list/draft/${TARGET_CAL_ID}`,
    fileFolder: `/wp/ecuProfile/list/public/${FILE_CAL_ID}`,
    /** Сортировка папки по имени по убыванию: свои строки и "AAT-REAL …" стоят в первых порциях. */
    folderQuery: '?sortBy=name&sortDir=desc',
    /** Страница, на которую приложение уводит с адреса несуществующего профиля. */
    notFound: /\/wp\/notFound/,
    /**
     * Строит адрес вкладки INFO public-профиля Cal ID кейса.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo(id: number): string {
      return `/wp/ecuProfile/list/public/${TARGET_CAL_ID}/profile/${id}/info`;
    },
    /**
     * Строит адрес вкладки "BINARIES & CONFIGURATIONS" профиля с ECM-файлом.
     * @param id Идентификатор профиля "AAT-REAL RAM 4MB".
     * @returns Путь страницы.
     */
    buildFileFiles(id: number): string {
      return `/wp/ecuProfile/list/public/${FILE_CAL_ID}/profile/${id}/files`;
    },
  },
  api: {
    targetFolder: `/api/ECUProfile/list/public/${TARGET_CAL_ID}`,
    passwordSecret: '/api/web-application/operation/secret/password',
    validateFile: /^\/api\/File\/Validate(Ecm|Tcm|Generic)File$/,
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Строит путь API замены профиля новым профилем.
     * @param sourceId Идентификатор исходного профиля.
     * @returns Путь POST-запроса замены.
     */
    buildReplaceNewPath(sourceId: number): string {
      return `/api/ECUProfile/${sourceId}/Replacement/New`;
    },
    /**
     * Строит путь списка конфигураций Cal ID для визарда создания.
     * @param calId Cal ID.
     * @returns Путь GET-запроса.
     */
    buildMapConfigsPath(calId: string): string {
      return `/api/calIds/${calId}/myEcuMapConfigs`;
    },
  },
  /** Задержка app-button после перерисовки или предыдущего клика (clickDelay стенда 300 мс) с запасом. */
  buttonClickDelayMs: 600,
  openWizardAttempts: 3,
  /** Префикс test-id строки профиля в списке папки; за ним id профиля. */
  profileRowTestIdPrefix: 'ecu_profile_id_',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Прокрутка колёсиком над последней строкой списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  wizardOpenTimeoutMs: 10_000,
  fileTransferTimeoutMs: 150_000,
  pageTimeoutMs: 60_000,
  testTimeoutMs: 480_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep: '2.1 Открывается шаг "1. Choose replacement option".',
    uploadStep:
      '3.1 Открывается шаг "2. Upload binary files" только с блоком "ECM BINARY FILE"; блок TCM отсутствует.',
    fileName: '4.1 В ECM-блоке отображается имя загруженного файла.',
    oemNo: '5.1 Выбран тоггл "No", а ECM corrections включён автоматически.',
    configurationStep: '6.1 Открывается шаг "3. Select configuration" со списками ECM и TCM.',
    ecmSelected: '7.1 Выбранная ECM-конфигурация отмечена иконкой галочки.',
    tcmSelected: '8.1 Выбранная TCM-конфигурация отмечена иконкой галочки.',
    adjustStep: '9.1 Открывается шаг "4. Adjust profile info".',
    releaseNotesStep: '10.1 Открывается шаг "5. Add release notes".',
    confirmStep: '11.1 Открывается шаг "6. Confirm replacement".',
    replacedModal: '12.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '13.1 Модальное окно закрывается.',
    profileType:
      '14.1 Поле "Profile type" содержит "Proprietary" только для ECM; тип TCM не отображается.',
  },
};

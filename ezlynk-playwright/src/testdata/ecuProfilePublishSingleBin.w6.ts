import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900469-001';
const CAL_ID = 'R672350BCA';

/** Номер повтора теста: метка прогона одна на воркер, а stable гоняет повторы в одном воркере. */
const repeat = { index: 0 };

/** Данные кейса AA-900469-001: draft ECU-профиль с одним BIN-файлом публикуется в корневую Public-папку. */
export const ECU_PROFILE_PUBLISH_SINGLE_BIN = {
  caseId: CASE_ID,
  title: 'Draft ECU-профиль с одним BIN-файлом публикуется в корневую Public-папку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  repeat,
  /** Общий профиль стенда — источник ECM-файла; только чтение. */
  sourceProfileName: 'AAT-REAL RAM 4MB',
  ecmFileName: `${CAL_ID}.bin`,
  /** Имя draft-профиля кейса с номером повтора и меткой прогона. */
  get profileName(): string {
    return createRunName(`AA-900469 single bin r${repeat.index}`);
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  oemNo: /^\s*No\s*$/,
  options: {
    publish: 'Publish',
    toDrafts: 'To drafts',
    delete: 'Delete',
  },
  buttons: {
    next: 'Next',
    create: 'Create',
    publish: 'Publish',
    confirm: 'Confirm',
    delete: 'Delete',
  },
  creationTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  publishTitles: {
    selectFolder: /^\s*1\. Select folder to publish\s*$/i,
    confirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  profileNameBlock: /^\s*PROFILE NAME\s*$/i,
  binaryFilesBlock: /^\s*Binary Files\s*$/i,
  ecmCheckboxLabel: /^\s*ECM file\s*$/,
  ecmBadge: /^\s*ECM\s*$/,
  tcmBadge: /^\s*TCM\s*$/,
  draftRootBreadcrumb: /^\s*Draft ECU Profiles\s*$/,
  publicRootBreadcrumb: /^\s*Public ECU Profiles\s*$/,
  routes: {
    publicTable: '/wp/ecuProfile/list/public',
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    publicTable: '/api/ECUProfile/list/public',
    /** Запрос порции списка ECU Profiles, который отправляет само приложение. */
    listPattern: /\/api\/ecuprofile\/list\//i,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    /**
     * Формирует путь публикации draft-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    /**
     * Формирует путь перевода public-профиля в Draft.
     * @param id Идентификатор профиля.
     * @returns Путь API перевода в Draft.
     */
    buildReturnToDraft: (id: number): string => `/api/ECUProfile/${id}/ReturnToDraft`,
  },
  /** Сортировка папки по имени по убыванию: строка нужного профиля ближе к началу списка. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Списки, публикация и перевод в Draft на стенде бывают дольше тайм-аута метода. */
  apiTimeoutMs: 90000,
  /** Скачивание и проверка файла на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  /** Задержка app-button (clickDelay 300 мс) с запасом: более ранний повторный клик стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Нажатия "Publish": клик до готовности шага стенд молча отбрасывает, запрос не уходит. */
  publishClickAttempts: 3,
  publishRequestTimeoutMs: 10000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Publish".',
    selectFolder:
      '2.1 Открывается шаг "1. Select folder to publish"; список содержит только корневую папку Cal ID, выбранную иконкой галочки.',
    confirmStep: '3.1 Открывается шаг "2. Confirm publishing".',
    profileName:
      '3.2 Нередактируемое поле "PROFILE NAME" содержит имя исходного draft ECU-профиля.',
    binaryFiles:
      '3.3 Блок "Binary Files" содержит только включённый неизменяемый чекбокс "ECM file".',
    wizardClosed: '4.1 Визард закрывается.',
    moved:
      '4.2 Исходный профиль отсутствует в корневой папке Cal ID на вкладке "DRAFT (M)" и отображается в корневой папке того же Cal ID на вкладке "PUBLIC (N)".',
    badges:
      '4.3 Под именем опубликованного профиля отображается плашка "ECM", а плашка "TCM" отсутствует.',
  },
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900764-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста: метка прогона одна на воркер, а stable гоняет повторы в одном воркере. */
const repeat = { index: 0 };

/** Данные кейса AA-900764-001: неотредактированный файл после публикации не отличается от оригинала. */
export const ECU_PROFILE_PUBLISH_UNEDITED = {
  caseId: CASE_ID,
  title: 'Неотредактированный файл после публикации не отличается от оригинала',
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
  sourceProfileName: 'AAT-REAL ECM only',
  ecmFileName: 'F1112C67E.bin',
  ecmFileSize: 3018130,
  /** Имя draft-профиля кейса с номером повтора и меткой прогона. */
  get profileName(): string {
    return createRunName(`AA-900764 draft r${repeat.index}`);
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
  newOptions: { createProfile: 'Create ECU Profile' },
  options: {
    publish: 'Publish',
    delete: 'Delete',
  },
  buttons: {
    next: 'Next',
    create: 'Create',
    publish: 'Publish',
    delete: 'Delete',
  },
  creationTitles: {
    vehicles: /^\s*1\. Review applicable vehicles\s*$/i,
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
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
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
  },
  /** Списки и публикация на стенде бывают дольше тайм-аута метода. */
  apiTimeoutMs: 90000,
  /** Скачивание и проверка файла на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  /** Сортировка папки по имени по убыванию: строка нужного профиля ближе к началу списка. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Догрузка порции списка при прокрутке на стенде бывает дольше 10 с. */
  listPortionTimeoutMs: 45000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать папку заново, если строка не догрузилась. */
  folderOpenAttempts: 2,
  /** Задержка app-button (clickDelay 300 мс) с запасом: более ранний повторный клик стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Нажатия "Publish": клик до готовности шага стенд молча отбрасывает, запрос не уходит. */
  publishClickAttempts: 3,
  publishRequestTimeoutMs: 10000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    identical: '2.1 Оригинальный и опубликованный файлы не отличаются.',
  },
};

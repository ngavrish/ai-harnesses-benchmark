import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900487-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900487-001: профиль переименовывается в имя существующей папки корня Cal ID.
 * Вместо общих "AAT-REAL pub 5" и "AAT-REAL Target folder" кейс работает с их собственными аналогами
 * с меткой прогона: параллельные варианты на одной учётке иначе переименовали бы свои профили
 * в одно и то же имя. Строки ищутся прокруткой таблицы с догрузкой порций (стенд отдаёт по 15 строк).
 */
export const ECU_PROFILE_RENAME_FOLDER_NAME = {
  caseId: CASE_ID,
  title: 'Профиль можно переименовать в имя существующей папки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общий public-профиль техника A — источник копии; сам не меняется. */
  templateProfileName: 'AAT-REAL pub 5',
  /** Аналог "AAT-REAL pub 5": собственный public-профиль кейса. */
  get profileName(): string {
    return createRunName('AA-0487 pub 5');
  },
  /** Аналог "AAT-REAL Target folder": собственная папка кейса в корне Cal ID. */
  get folderName(): string {
    return createRunName('AA-0487 Target folder');
  },
  options: {
    copy: 'Copy',
    publish: 'Publish',
    rename: 'Rename',
    delete: 'Delete',
    createFolder: 'Create folder',
  },
  buttons: {
    create: 'Create',
    ok: 'OK',
    save: 'Save',
    delete: 'Delete',
    next: 'Next',
    publish: 'Publish',
  },
  folderNamePlaceholder: 'Folder name',
  renameModal: 'app-rename-ecu-profile-modal',
  titles: {
    /** Текст заголовка окна в DOM. */
    renameModal: /^\s*RENAME PROFILE\s*$/,
    publishSelectFolder: /^\s*1\. Select folder to publish\s*$/i,
    deleteModal: /^\s*delete 1 item\s*$/i,
  },
  /** Текст вкладки в DOM строчный ("info"); заглавными его делает CSS. */
  infoTab: /^\s*info\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Запросы, которые отправляет само приложение: тест только ждёт их ответов. */
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Формирует путь сохранения имени профиля: PUT /api/ECUProfile/<id>/Name.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildRename: (id: number): string => `/api/ECUProfile/${id}/Name`,
    /**
     * Формирует путь публикации draft-профиля: POST /api/ECUProfile/<id>/Publish.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  /** Копирование, публикация и сохранение имени на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  /** Удаление и загрузка страницы на стенде бывают дольше минуты. */
  deleteTimeoutMs: 240000,
  appLoadTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Догрузка порций таблицы папки прокруткой: стенд отдаёт по 15 строк, папки идут первыми. */
  maxListPortions: 20,
  rowScrollAttempts: 3,
  rowPortionTimeoutMs: 12000,
  folderOpenAttempts: 2,
  wheelPx: 2000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME PROFILE".',
    nameEntered: '3.1 Поле "Name" содержит имя существующей папки.',
    renamedInTable:
      '4.1 Модальное окно закрывается, а в таблице отображается профиль с именем существующей папки.',
    infoOpened: '5.1 Открывается вкладка "INFO" профиля, на которой отображается то же имя.',
  },
};

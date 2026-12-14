import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900471-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (--repeat-each в одном воркере); задаётся фикстурой перед подготовкой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900471-001: окно "SELECT A DRAFT FOLDER" для владельца нерасшаренного public-профиля. */
export const ECU_PROFILE_TO_DRAFTS_FOLDERS = {
  caseId: CASE_ID,
  title: 'Модальное окно перевода в Draft доступно владельцу нерасшаренного редактируемого профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Шаблон профиля кейса: PUBLIC-профиль того же Cal ID (сам он без "To drafts" — расшарен). */
  templateProfileName: 'AAT-REAL pub 5',
  /** Имя профиля кейса с номером повтора и меткой прогона: копия шаблона, опубликованная в корень PUBLIC. */
  get profileName(): string {
    return createRunName(`AA-900471 to drafts r${runLabel.repeat}`);
  },
  /** Имена подпапок корня DRAFT из Preconditions (кейс их не называет) с номером повтора и меткой прогона. */
  get folderNames(): string[] {
    return [
      createRunName(`AA-900471 folder A r${runLabel.repeat}`),
      createRunName(`AA-900471 folder B r${runLabel.repeat}`),
    ];
  },
  options: {
    copy: 'Copy',
    publish: 'Publish',
    toDrafts: 'To drafts',
    delete: 'Delete',
    createFolder: 'Create folder',
  },
  buttons: {
    create: 'Create',
    ok: 'OK',
    delete: 'Delete',
    cancel: 'Cancel',
    next: 'Next',
    publish: 'Publish',
  },
  folderNamePlaceholder: 'Folder name',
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
    hierarchy: '/api/ecuProfileItems/hierarchy',
    /** Список корня Cal ID на вкладке DRAFT, который запрашивает страница (без folderId). */
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь публикации draft-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  titles: {
    draftFolderModal: /^\s*SELECT A DRAFT FOLDER\s*$/,
    publishSelectFolder: /^\s*1\. Select folder to publish\s*$/i,
    deleteModal: /^\s*DELETE 1 item\s*$/i,
  },
  /** Копирование, публикация, списки папок и удаление на стенде бывают дольше тайм-аута метода по умолчанию. */
  apiTimeoutMs: 60000,
  /** Удаление и загрузка страницы в отдельной вкладке на стенде бывают дольше минуты. */
  deleteTimeoutMs: 240000,
  appLoadTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Догрузка порций таблицы папки прокруткой: стенд отдаёт по 15 строк, в корне DRAFT ~90 папок. */
  maxListPortions: 20,
  rowScrollAttempts: 3,
  rowPortionTimeoutMs: 12000,
  folderOpenAttempts: 2,
  wheelPx: 2000,
  /** Сколько раз сверять дерево окна с вкладкой DRAFT: другие прогоны меняют папки корня на общем стенде. */
  folderCompareAttempts: 3,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "To drafts".',
    modal: '2.1 Открывается модальное окно "SELECT A DRAFT FOLDER".',
    folderList:
      '2.2 В списке отображаются корневая папка Cal ID и те же вложенные подпапки, что на вкладке "DRAFT (M)".',
    rootSelected:
      '2.3 Корневая папка Cal ID выбрана по умолчанию, и рядом с её названием отображается иконка галочки.',
  },
};

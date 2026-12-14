import { createRunName } from './runData.js';

const CASE_ID = 'AA-900316-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900316-001: вложенная папка на PUBLIC и DRAFT сохраняет действия строк, "Auto Share",
 * рейт-тег, сортировку, фильтр "Owner" и "+ New" корневой папки Cal ID.
 */
export const ECU_PROFILE_NESTED_FOLDER_ACTIONS = {
  caseId: CASE_ID,
  title:
    'Вложенная папка сохраняет действия строк, сортировку, фильтры и "+ New" корневой папки Cal ID на PUBLIC и DRAFT @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Префикс папок кейса всех прогонов: общий профиль в такой папке — остаток прерванного прогона. */
  casePrefix: 'AA-900316 ',
  /** Папки кейса: имена с меткой прогона. */
  folderNames: {
    publicFolder: createRunName('AA-900316 public folder'),
    publicSub: createRunName('AA-900316 public sub'),
    draftFolder: createRunName('AA-900316 draft folder'),
    draftSub: createRunName('AA-900316 draft sub'),
  },
  /** Общие профили стенда: источники копий и расшаренный техником B профиль (только читаются). */
  profiles: {
    pub3: 'AAT-REAL pub 3',
    pub5: 'AAT-REAL pub 5',
    bRated: 'AAT-REAL B rated',
    ecmtcm: 'AAT-REAL ECMTCM 1',
    ecmOnly: 'AAT-REAL ECM only',
  },
  /**
   * Собственные копии общих профилей с меткой прогона: Copy создаёт их в DRAFT, копии pub 3/pub 5
   * публикуются в папку кейса PUBLIC, копии ECMTCM 1/ECM only перемещаются в папку кейса DRAFT.
   */
  copyNames: {
    pub3: createRunName('AAT-REAL pub 3 AA-900316'),
    pub5: createRunName('AAT-REAL pub 5 AA-900316'),
    ecmtcm: createRunName('AAT-REAL ECMTCM 1 AA-900316'),
    ecmOnly: createRunName('AAT-REAL ECM only AA-900316'),
  },
  publicCopies: ['pub3', 'pub5'] as const,
  draftCopies: ['ecmtcm', 'ecmOnly'] as const,
  /** Рейт-теги Preconditions и рейт-тег шага 4. */
  rates: {
    pub3: 'Unrated',
    pub5: 'Rate A',
    bRated: 'Rate C',
    ecmtcm: 'Unrated',
    ecmOnly: 'Unrated',
    step: 'Rate B',
  },
  /** Пункты меню 3dot и кнопки модальных окон. */
  menu: {
    move: 'Move',
    copy: 'Copy',
    publish: 'Publish',
    create: 'Create',
    delete: 'Delete',
    next: 'Next',
    ok: 'OK',
    confirm: 'Confirm',
  },
  moveModalTitle: /move 1 item to/i,
  confirmPublishingTitle: /^\s*2\. Confirm publishing\s*$/i,
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  profileCreatedTitle: 'PROFILE CREATED',
  autoShareFolderTitle: /^\s*Auto Share Folder\s*$/i,
  /** Подпись переключателя "Auto Share" строки профиля по состоянию isGeneric. */
  autoShareLabels: {
    on: /^\s*on\s*$/i,
    off: /^\s*off\s*$/i,
  },
  /** Опции дропдауна "+ New". */
  newOptions: ['Create folder', 'Create ECU Profile', 'View demo'],
  /** Подписи кликабельных заголовков столбцов по значению параметра sortBy. */
  sortHeaders: {
    name: 'Name',
    owner: 'Owner',
    rate: 'Rate',
  },
  /** Заголовки, которые шаг 5 нажимает по порядку: каждый дважды (оба направления). */
  sortClicks: ['name', 'name', 'owner', 'owner', 'rate', 'rate'] as const,
  /** Сортировка списка без сохранённого состояния: "Name" по возрастанию. */
  defaultSort: { sortBy: 'name', dir: 'asc' },
  /** Опции "Date Added" меню сортировки по направлению и значение sortBy их запроса. */
  dateSort: {
    sortBy: 'uploaded',
    dirs: ['desc', 'asc'] as const,
    options: {
      desc: 'Date Added (latest first)',
      asc: 'Date Added (earliest first)',
    },
  },
  /** Локаль сравнения отображаемых имён. */
  collatorLocale: 'en',
  /** Пункты фильтра "Owner" в порядке шага 6. */
  ownerOptions: ['shared', 'created'] as const,
  /** Префиксы test-id строк таблицы папки. */
  rowTestIdPrefix: {
    folder: 'ecu_folder_id_',
    profile: 'ecu_profile_id_',
  },
  routePrefix: '/wp/ecuProfile/list/',
  apiPrefix: '/api/ECUProfile/list/',
  api: {
    profile: '/api/ECUProfile/',
    rateTag: '/RateTag',
    generic: '/Generic',
    moveToFolder: '/moveToFolder',
    publish: '/Publish',
    copyName: '/api/ECUProfile/CopyName',
    copy: '/api/ECUProfile/Drafts',
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Запрос всего содержимого папки без фильтра "Owner"; папка задаётся параметром folderId. */
  listQuery: 'sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3',
  scrollStepPx: 5000,
  scrollWaitMs: 5000,
  listTimeoutMs: 60000,
  slowResponseTimeoutMs: 120000,
  /** 4 копии, 2 публикации, 3 перемещения, папки, ~20 загрузок списка и Cleanup. */
  testTimeoutMs: 900000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 8.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    rows: '1.1 Таблица отображает ECU-профили и подпапки; у обеих записей появляется кнопка с иконкой 3dot.',
    autoShare: '2.1 Public-профиль меняет состояние "Auto Share".',
    folderModal: '3.1 Для подпапки открывается модальное окно "Auto Share Folder".',
    rate: '4.1 В строке профиля отображается выбранный рейт-тег.',
    sort: '5.1 Подпапки остаются выше профилей; каждая сортировка упорядочивает записи отдельно внутри группы подпапок и внутри группы профилей.',
    filter: '6.1 Фильтры изменяют только набор профилей; подпапки остаются в таблице.',
    newMenu: '7.1 Дропдаун содержит "Create folder", "Create ECU Profile" и "View demo".',
    draft:
      '8.1 В draft-варианте доступны те же действия, кроме public-only контролов; сортировка, фильтрация и "+ New" сохраняют описанное поведение.',
  },
};

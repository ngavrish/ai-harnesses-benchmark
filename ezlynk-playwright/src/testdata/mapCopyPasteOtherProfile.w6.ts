import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900736-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900736-001: copy/paste по хоткеям в другой профиль переносит те же значения
 * в диапазон того же размера.
 */
export const MAP_COPY_PASTE_OTHER_PROFILE = {
  caseId: CASE_ID,
  title:
    'Copy/paste по хоткеям в другой профиль переносит те же значения в диапазон того же размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /**
   * Профиль A: общий "AAT-REAL ECMTCM 1" лежит в PUBLIC и открывается только для чтения, поэтому
   * кейс работает с его черновой копией с меткой прогона.
   */
  sourceProfile: {
    origin: 'AAT-REAL ECMTCM 1',
    folder: 'public' as const,
    copyName: createRunName('AA-900736 A'),
  },
  /** Профиль B: черновая копия общего "AAT-REAL AA-900675 copy" с меткой прогона. */
  targetProfile: {
    origin: 'AAT-REAL AA-900675 copy',
    folder: 'draft' as const,
    copyName: createRunName('AA-900736 B'),
  },
  map: {
    name: 'Torque axis Tq to Fuel Qty (EOM2)',
    root: 'ECM MAPS',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM2)'],
  },
  /**
   * Диапазон кейса — ячейки строк 1–2 и столбцов 1–2 (индексы с 0). Мапа на стенде — осевой ряд
   * из одной строки, поэтому существуют только ячейки строки 1: диапазон 1×2 (решение заказчика
   * 07.12.2026: верно поведение стенда).
   */
  rows: [0, 1],
  columns: [0, 1],
  /**
   * Значения, которые Preconditions задают ячейкам диапазона копии B: у исходных A и B эти ячейки
   * совпадают, и без подготовки 5.1 прошла бы без вставки. Задаются справа налево (ось возрастает).
   */
  targetPreset: [
    { column: 1, value: '20' },
    { column: 0, value: '10' },
  ],
  copyOption: 'Copy',
  openInEditorOption: 'Open in Editor',
  deleteOption: 'Delete',
  createButton: 'Create',
  okButton: 'OK',
  copyModal: 'app-copy-ecu-profile-modal',
  deleteModal: 'app-delete-ecu-item-modal',
  deleteModalTitle: /^\s*DELETE 1 ITEM\s*$/i,
  profileCreatedTitle: 'PROFILE CREATED',
  copyKey: 'Control+c',
  pasteKey: 'Control+v',
  cellIdPattern: /^sheet-map-cell-(\d+)-(\d+)$/,
  clipboardPermissions: ['clipboard-read', 'clipboard-write'],
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    ecuProfiles: '/wp/ecuProfile',
    editor: '/wp/ecueditor/',
  },
  api: {
    /** Запрос порции списка папки, который отправляет само приложение. */
    listPattern: /\/api\/ecuprofile\/list\//i,
    copyProfile: '/api/ECUProfile/Drafts',
    copyName: '/api/ECUProfile/CopyName',
    mapValue: '/api/ECUMapDataValue/',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Ответы копирования, списков и редактора на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  editorTimeoutMs: 120000,
  /** Одна попытка выделения или раскрытия узла внутри повторов до editorTimeoutMs. */
  attemptTimeoutMs: 5000,
  /** Сортировка корня Cal ID: засеянные "AAT-REAL …" по убыванию стоят сразу за папками. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  /** Сколько порций списка догружать прокруткой: корень DRAFT длинный. */
  maxListPortions: 40,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать корень заново, если порция оборвалась и строки нет. */
  folderOpenAttempts: 2,
  testTimeoutMs: 1500000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    size: '4.1 Размеры целевого диапазона совпадают с размерами скопированного: вставка занимает ячейки строк 1–2 и столбцов 1–2.',
    values:
      '5.1 Каждая из 4 ячеек назначения равна значению той же позиции, записанному в профиле A.',
  },
};

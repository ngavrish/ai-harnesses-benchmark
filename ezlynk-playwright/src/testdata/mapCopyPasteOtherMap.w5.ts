import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900735-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900735-001: copy/paste по хоткеям в другую мапу переносит те же значения в диапазон
 * того же размера.
 */
export const MAP_COPY_PASTE_OTHER_MAP = {
  caseId: CASE_ID,
  title: 'Copy/paste по хоткеям в другую мапу переносит те же значения в диапазон того же размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона вместо общего "AAT-REAL AA-900675 copy": копия
   * "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, те же мапы).
   */
  profileName: createRunName('AA-900735 draft'),
  calId: CAL_ID,
  /** Источник копии: публичный профиль того же Cal ID с исходными данными мап (общие данные стенда). */
  sourceProfileName: 'AAT-REAL pub 5',
  createButton: 'Create',
  copyModalHost: 'app-ecu-profile-editable-copy-modal',
  options: { openInEditor: 'Open in Editor', delete: 'Delete' },
  accessNow: 'Access now',
  mapRoot: 'ECM MAPS',
  routes: {
    onboarding: '/wp/onboarding',
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка по имени по убыванию: засеянные "AAT-REAL …" и копии "AA-…" стоят ближе к началу. */
    folderQuery: '?sortBy=name&sortDir=desc',
    editor: '/wp/ecueditor/',
    notFound: /\/wp\/notFound/,
  },
  /** Префикс test-id строки профиля в таблице папки. */
  profileRowIdPrefix: 'ecu_profile_id_',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько ждать новой порции строк после одной прокрутки: дольше обрыва запроса шлюзом (30 с) за три попытки. */
  listPortionTimeoutMs: 12000,
  /** Сколько раз открывать папку заново, если строки нет (оборванная порция не перезапрашивается). */
  folderOpenAttempts: 3,
  /** Раскрытие узла дерева: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  /** Мапа A — источник копирования. */
  sourceMap: {
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
  },
  /** Мапа B — назначение вставки. */
  targetMap: {
    name: 'Torque axis Tq to Fuel Qty (EOM1)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM1)'],
  },
  /** Диапазон кейса: первые две строки и первые два столбца (индексы с 0). */
  rows: [0, 1],
  columns: [0, 1],
  copyKey: 'Control+c',
  pasteKey: 'Control+v',
  cellIdPattern: /^sheet-map-cell-(\d+)-(\d+)$/,
  /** Запросы, которые отправляет само приложение; тест только ждёт их ответов. */
  api: {
    mapValue: '/api/ECUMapDataValue/',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Порция списка папки. */
    listPortion: /\/api\/ecuprofile\/list\//i,
  },
  /** Имя ошибки Playwright при истечении тайм-аута: только она повторяет вход. */
  timeoutErrorName: 'TimeoutError',
  /** Одна попытка протяжки внутри повторов до editorTimeoutMs. */
  selectionTimeoutMs: 5000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    size: '4.1 Размеры целевого диапазона совпадают с размерами скопированного.',
    values:
      '5.1 Каждая ячейка назначения равна скопированному значению из той же позиции исходного диапазона мапы A.',
  },
};

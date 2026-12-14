import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900730-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900730-001: все типы "Blending" на мапе с 3D-графиком "Torque to Fuel Qty (EOM0)"
 * применяются кнопкой типа и клавишей Enter.
 */
export const THREE_DIMENSIONAL_BLENDING = {
  caseId: CASE_ID,
  title: 'Все типы "Blending" на мапе с 3D-графиком применяются кнопкой и по Enter',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только для чтения),
   * а данные этой мапы испорчены прежними прогонами. Поэтому черновик делается из "AAT-REAL pub 5"
   * (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, конфигурации по умолчанию).
   */
  copyName: createRunName('AA-900730 draft'),
  calId: CAL_ID,
  /** Источник копии: публичный профиль того же Cal ID с исходными данными мап (общие данные стенда). */
  sourceProfileName: 'AAT-REAL pub 5',
  createButton: 'Create',
  copyModalHost: 'app-ecu-profile-editable-copy-modal',
  options: { openInEditor: 'Open in Editor', delete: 'Delete' },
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
  /** 3D-мапа кейса (ECM MAPS → Injection Quantity → Main Injection): 16×16 точек. */
  map: {
    name: 'Torque to Fuel Qty (EOM0)',
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
    pointsCount: 256,
  },
  /** Id canvas 3D-графика (начинается с цифры, поэтому селектор по атрибуту). */
  plotCanvasId: '3dplot-canvas',
  /** Прозрачность пикселей точек в буфере распознавания нажатий графика (у области между точками — иная). */
  pickPointAlpha: 254,
  /** Строка 600 RPM (ось Y, индекс 1). */
  row: { y: 1, label: '600' },
  /**
   * Столбцы 11–74 (ось X, индексы 1..3); ячейка таблицы sheet-map-cell-<y>-<x>. Столбца 40 на стенде
   * нет: между 11 и 74 только 37 — его значение записывается вместо столбца 40.
   */
  columns: [
    { x: 1, label: '11' },
    { x: 2, label: '37' },
    { x: 3, label: '74' },
  ],
  /**
   * Ячейка, к которой применяется "Blending": блок показывается только при выделении одной ячейки
   * (при выделении 11–74 он скрыт) — берётся ячейка из выделения шага 3, столбец 37.
   */
  blendColumn: 2,
  /**
   * Типы "Blending" в порядке применения кнопкой. changesNeighbours — нажатие кнопки сразу перестраивает
   * соседние ячейки строки и сохраняется на стенде ("None" — без перестроения и без сохранения).
   */
  buttonTypes: [
    { name: 'Linear', changesNeighbours: true },
    { name: 'Quadratic', changesNeighbours: true },
    { name: 'None', changesNeighbours: false },
  ],
  /** Типы "Blending" в порядке применения клавишей Enter. */
  enterTypes: [
    { name: 'None', changesNeighbours: false },
    { name: 'Linear', changesNeighbours: true },
    { name: 'Quadratic', changesNeighbours: true },
  ],
  /** Значение, которое вводится в "Adjust" перед Enter, и префикс "=": задаёт значение выбранной ячейки. */
  enterValue: '10',
  adjustPrefix: '=',
  /** Значение выбранной ячейки в таблице после Enter. */
  enterResult: '10.0',
  /** Класс активной кнопки типа в блоке "Blending". */
  activeClass: /\bblending-menu-active\b/,
  /** Класс скрытого блока "Blending". */
  hiddenClass: /\bng-hide\b/,
  /** Класс выделенной ячейки таблицы. */
  selectedClass: /\bsheet-map-cell-selected\b/,
  /** Клавиши отмены последнего действия: отдельной кнопки отмены в ECU Editor нет. */
  undoKeys: 'Control+z',
  /** Запросы, которые отправляет само приложение; тест только ждёт их ответов. */
  api: {
    mapValue: '/api/ECUMapDataValue/',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Порция списка папки. */
    listPortion: /\/api\/ecuprofile\/list\//i,
  },
  /** Раскрытие узла дерева и клик по мапе: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  /** Одна попытка протяжки внутри повторов до editorTimeoutMs. */
  selectionTimeoutMs: 5000,
  plotTimeoutMs: 60000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    buttonApplied: '4.1 Blending всех типов применён.',
    enterApplied: '5.1 Blending всех типов применён.',
  },
};

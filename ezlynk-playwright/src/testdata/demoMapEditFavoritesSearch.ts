const CASE_ID = 'AA-900755-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Вид первой ячейки мапы: ячейка таблицы или значение первого параметра списка. */
export type CaseMapKind = 'table' | 'parameter';

/** Мапа шага 1: тип данных мапы, вид первой ячейки и путь имён от корня "ECM MAPS". */
export type CaseMap = { type: string; kind: CaseMapKind; path: string[] };

/**
 * Данные кейса AA-900755-001: в demo-профиле доступны редактирование мап всех типов, избранное и поиск
 * в "All maps" и "Favorites".
 */
export const DEMO_MAP_EDIT_FAVORITES_SEARCH = {
  caseId: CASE_ID,
  title:
    'В demo-профиле доступны редактирование мап всех типов, избранное и поиск в "All maps" и "Favorites"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Адрес сервера стенда из WEB_BASE_URL без завершающего "/". */
  get baseUrl(): string {
    const value = process.env.WEB_BASE_URL;
    if (!value) throw new Error('Не задан WEB_BASE_URL');
    return value.replace(/\/+$/, '');
  },
  viewDemoOption: 'View demo',
  acceptButton: 'Accept',
  /**
   * Временные baseline-профили других прогонов (имя начинается с номера кейса "AA-9xxxxx") стоят в начале
   * списка и удаляются их прогонами; "первый baseline-профиль" выбирается среди общих профилей стенда.
   */
  runBaselinePattern: /^\s*AA-\d{6}\b/,
  stepTitles: {
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  /** Корень дерева мап demo-профиля. */
  mapRoot: 'ECM MAPS',
  /**
   * По одной мапе каждого типа данных мапы, встречающегося в дереве (поле type данных мапы):
   * таблица Z, кривая Y, оси XSeries и YSeries, список параметров PList.
   */
  maps: [
    {
      type: 'Z',
      kind: 'table',
      path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
    },
    {
      type: 'Y',
      kind: 'table',
      path: ['Injection Pressure', 'Regulator Control', 'FPR Fuel Flow to Current Conversion'],
    },
    { type: 'XSeries', kind: 'table', path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'] },
    { type: 'YSeries', kind: 'table', path: ['Axis', 'Press axis Injection Duration'] },
    { type: 'PList', kind: 'parameter', path: ['Vehicle Speed Limits'] },
  ] satisfies CaseMap[],
  /** Мапа шага 2 и путь к ней в дереве "ECM MAPS". */
  favoriteMap: {
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
  },
  /** Прибавка к исходному значению первой ячейки. */
  increment: 1,
  /** Допуск сравнения отображаемых чисел. */
  valueTolerance: 1e-6,
  query: 'Torque',
  /** Совпадение имени мапы с запросом без учёта регистра. */
  queryPattern: /torque/i,
  highlightText: /^\s*Torque\s*$/i,
  filters: { allMaps: 'All maps', favorites: 'Favorites' },
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    ecuEditor: '/wp/ecueditor/',
  },
  api: {
    /** GET данных мапы и POST сохранения: /api/ECUMapDataValue/<profileId>/<catalogId>. */
    mapValue: '/api/ECUMapDataValue/',
    /** PUT/DELETE /api/ECUProfileMap/<profileId>/<catalogId>/favorite. */
    favorite: '/api/ECUProfileMap/',
  },
  locators: {
    search: '#main_menu_screen_search',
    filterButton: '#main-menu-screen-filter .dropdown-toggle',
    filterItem: '#main-menu-screen-filter > ul.dropdown-menu > li',
    favoritesList: '#main_menu_favorites_container',
    favoriteItem: '.menu-item-name.map-favorites',
    favoritesNotFound: '#main-screen-not-found-layout-favorites',
    highlight: 'mark.name-highlight',
    fullName: '.name-fullname',
    mapName: '.map-header-container .map-name',
    mapStar: '.map-header-container a.favorite-button',
    firstCell: '#sheet-map-cell-0-0',
    adjustInput: '.sheet-panel-header-active #adjustInput',
    firstParameterInput: '.parameter-table-row .parameter-value input',
    exitButton: '.ecu-editor-exit-menu__button',
  },
  /** Ожидание загрузки редактора, мап и ответов API под нагрузкой стенда. */
  editorTimeoutMs: 120000,
  /** Ожидание раскрытия узла дерева после одного клика. */
  treeNodeTimeoutMs: 15000,
  /** Ожидание применения фильтра дерева после ввода запроса. */
  filterTimeoutMs: 30000,
  /** Повтор ввода значения, только если стенд ответил на сохранение 5xx. */
  saveAttempts: 2,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mapsEditable: '1.1 Мапы всех типов доступны для просмотра и редактирования.',
    favoriteAdded: '2.1 Мапа добавлена в избранное.',
    searchResults: '3.1 Поиск в "All maps" и в "Favorites" показывает мапы по введённому названию.',
  },
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900745-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900745-001: поиск мап работает по всем мапам и по "Favorites".
 */
export const ECU_MAP_SEARCH = {
  caseId: CASE_ID,
  title: 'Поиск мап работает по всем мапам и по "Favorites"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона вместо общего "AAT-REAL ECMTCM 1" (на стенде он PUBLIC
   * с повреждёнными данными): копия "AAT-REAL pub 5" — тот же Cal ID, модули ECM+TCM, тот же набор мап.
   */
  profileName: createRunName('AA-900745 draft'),
  /** Поисковый запрос кейса. */
  query: 'Torque',
  /** Совпадение с запросом без учёта регистра (стенд подсвечивает совпавшую часть имени). */
  queryPattern: /torque/i,
  /** Текст подсветки совпадения в имени мапы. */
  highlightText: /^\s*Torque\s*$/i,
  /** Мапа, добавленная в "Favorites" перед кейсом, и путь к ней в дереве "ECM MAPS". */
  favoriteMap: {
    name: 'Torque to Fuel Qty (EOM0)',
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
  },
  filters: { allMaps: 'All maps', favorites: 'Favorites' },
  calId: CAL_ID,
  /** Источник копии: публичный профиль того же Cal ID с исходными данными мап (общие данные стенда). */
  sourceProfileName: 'AAT-REAL pub 5',
  createButton: 'Create',
  copyModalHost: 'app-ecu-profile-editable-copy-modal',
  options: { delete: 'Delete' },
  mapRoot: 'ECM MAPS',
  routes: {
    onboarding: '/wp/onboarding',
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
  /** Запросы, которые отправляет само приложение; тест только ждёт их ответов. */
  api: {
    /** Звезда "Favorites": PUT/DELETE /api/ECUProfileMap/<profileId>/<mapCatalogId>/favorite. */
    favorite: '/api/ECUProfileMap/',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Порция списка папки. */
    listPortion: /\/api\/ecuprofile\/list\//i,
  },
  editorTimeoutMs: 120000,
  locators: {
    search: '#main_menu_screen_search',
    favoriteItem: '.menu-item-name.map-favorites',
    highlight: 'mark.name-highlight',
    fullName: '.name-fullname',
    favoritesNotFound: '#main-screen-not-found-layout-favorites',
  },
  /** Ожидание применения фильтра дерева после ввода запроса. */
  filterTimeoutMs: 30000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    allMaps: '1.1 Отображаются мапы, содержащие "Torque" в названии, среди всех мап.',
    favorites: '2.1 Отображаются мапы, содержащие "Torque" в названии, среди мап в "Favorites".',
  },
};

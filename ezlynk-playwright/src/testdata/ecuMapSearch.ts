import { createRunName } from './runData.js';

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
  /** Список корня Cal ID: в PUBLIC больше 100 записей, поэтому страница — 500. */
  buildList: (folder: 'public' | 'draft'): string =>
    `/api/ECUProfile/list/${folder}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
  /** Звезда "Favorites": PUT/DELETE /api/ECUProfileMap/<profileId>/<mapCatalogId>/favorite. */
  api: { favorite: '/api/ECUProfileMap/' },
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

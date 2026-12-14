import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900744-001';

/** Id мапы "Torque to Fuel Qty (EOM0)" в каталоге конфигурации профиля. */
const MAP_CATALOG_ID = 247572;

/**
 * Данные кейса AA-900744-001: при добавлении мапы "Torque to Fuel Qty (EOM0)" в избранное рядом с её
 * именем в дереве мап появляется жёлтая звёздочка, мапа доступна в "Favorites".
 */
export const ECU_MAP_FAVORITES_STAR = {
  caseId: CASE_ID,
  title:
    'При добавлении мапы в избранное рядом с её именем появляется жёлтая звёздочка, мапа доступна в "Favorites"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только чтение — звезды
   * избранного в заголовке мапы нет) и с повреждёнными данными, поэтому черновик делается из
   * "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM). Избранное хранится на профиле, так что
   * своя копия не пересекается с другими прогонами.
   */
  copyName: createRunName('AA-900744 draft'),
  /** Мапа кейса (ECM MAPS → Injection Quantity → Main Injection). */
  map: { name: 'Torque to Fuel Qty (EOM0)', catalogId: MAP_CATALOG_ID },
  /** Локаторы звёзд избранного и раздела "Favorites" (проверены вручную). */
  selectors: {
    /** Звёздочка рядом с именем мапы в дереве мап: скрыта, пока мапа не в избранном. */
    treeStar: `#main_menu_${MAP_CATALOG_ID}_title .favorite-button`,
    /** Звезда в заголовке открытой мапы; класс disabled — мапа не в избранном. */
    headerStar: '.map-header-container a.favorite-button',
    /** Кнопка фильтра дерева мап (All maps / Custom tiers / Favorites). */
    filterButton: '#main-menu-screen-filter .dropdown-toggle',
    /** Пункты меню фильтра дерева мап. */
    filterItems: '#main-menu-screen-filter > ul.dropdown-menu > li',
    /** Раздел "Favorites" левой секции. */
    favoritesSection: '#main_menu_favorites_container',
    /** Имена мап в разделе "Favorites". */
    favoriteMapNames: '#main_menu_favorites_container .menu-item-name.map-favorites .name-fullname',
  },
  /** Пункт фильтра дерева мап, открывающий раздел "Favorites". */
  favoritesFilter: 'Favorites',
  /** Класс звезды заголовка, пока мапа не в избранном. */
  notFavoriteClass: /\bdisabled\b/,
  /** Адрес избранного мапы профиля: PUT добавляет, DELETE исключает. */
  buildFavoritePath: (profileId: number): string =>
    `/api/ECUProfileMap/${profileId}/${MAP_CATALOG_ID}/favorite`,
  /**
   * Жёлтый цвет значка: оттенок (HSL) в диапазоне жёлто-оранжевых тонов и заметная насыщенность. На стенде
   * значок звёздочки дерева залит #FF9E20.
   */
  yellow: { minHue: 30, maxHue: 65, minSaturation: 50 },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    treeStar: '1.1 Рядом с именем мапы в дереве мап отображается жёлтая звёздочка.',
    favorites: '2.1 Мапа доступна в разделе "Favorites".',
  },
};

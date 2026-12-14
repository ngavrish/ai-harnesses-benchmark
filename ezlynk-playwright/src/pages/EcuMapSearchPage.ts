import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_MAP_SEARCH as data } from '../testdata/ecuMapSearch.js';
import { EcuProfileEditorAccessPage } from './EcuProfileEditorAccessPage.w5-1.js';

type MapSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapSearchFixtures.js').test>[2]
>[0];

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/** Состояние фильтра дерева мап: число мап всего, не скрытых поиском и совпадающих по имени. */
type TreeFilterState = {
  total: number;
  shown: number;
  nameMatches: number;
  nameMatchesShown: number;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Проверяет в браузере, что фильтр поиска скрыл хотя бы один узел дерева мап.
 * @returns Признак скрытого узла.
 */
function hasFilteredTreeNode(): boolean {
  for (const node of document.querySelectorAll<HTMLElement>('.root-catalog .catalog'))
    if (node.style.display === 'none') return true;
  return false;
}

/**
 * Считает в браузере мапы дерева (узлы без дочерних узлов): всего, не скрытые поиском (display: none
 * на самом узле или на предке), совпадающие с запросом по имени.
 * @param pattern Источник и флаги регулярного выражения совпадения имени.
 * @param pattern.source Источник регулярного выражения.
 * @param pattern.flags Флаги регулярного выражения.
 * @returns Состояние фильтра дерева.
 */
function countTreeFilter(pattern: { source: string; flags: string }): TreeFilterState {
  const match = new RegExp(pattern.source, pattern.flags);
  const state: TreeFilterState = { total: 0, shown: 0, nameMatches: 0, nameMatchesShown: 0 };
  for (const node of document.querySelectorAll('.root-catalog .catalog')) {
    if (node.querySelector(':scope > [id$="_groups"] .catalog')) continue;
    let shown = true;
    for (
      let item: Element | null = node;
      item;
      item = item.parentElement?.closest('.catalog') ?? null
    )
      if ((item as HTMLElement).style.display === 'none') shown = false;
    const named = match.test(
      node.querySelector(':scope > .menu-item-name .name-fullname')?.textContent ?? '',
    );
    state.total += 1;
    if (shown) state.shown += 1;
    if (named) state.nameMatches += 1;
    if (named && shown) state.nameMatchesShown += 1;
  }
  return state;
}

/**
 * ECU Editor черновой копии профиля: поиск мап в режимах фильтра дерева "All maps" и "Favorites";
 * подготовка и уборка кейса AA-900745-001. Копия, вкладка редактора, дерево мап, звезда "Favorites"
 * и Cleanup — как в AA-900673-001.
 */
export class EcuMapSearchPage extends EcuProfileEditorAccessPage {
  /** Запрос введён в поиск мап этим прогоном. */
  private searchTyped = false;

  /** Мапа EOM0 добавлена в "Favorites" этим прогоном. */
  private favoriteSet = false;

  /**
   * Возвращает вкладку ECU Editor: копия открывается в основной вкладке сразу после создания.
   * @returns Браузерная страница редактора.
   */
  override get editorPage(): Page {
    return this.page;
  }

  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит поле поиска мап левой секции редактора.
   * @returns Локатор поля поиска.
   */
  get mapSearchInput(): Locator {
    return this.editorPage.locator(data.locators.search);
  }

  /**
   * Находит видимые записи списка "Favorites".
   * @returns Локатор видимых записей избранного.
   */
  get visibleFavoriteItems(): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({ visible: true });
  }

  /**
   * Находит плейсхолдер "Nothing is found" списка "Favorites".
   * @returns Локатор плейсхолдера.
   */
  get favoritesNotFound(): Locator {
    return this.editorPage.locator(data.locators.favoritesNotFound);
  }

  /**
   * Находит запись мапы в списке "Favorites" по полному имени (во время поиска имя показано по частям
   * с подсветкой совпадения, а полное имя скрыто).
   * @param name Имя мапы.
   * @returns Локатор записи избранного.
   */
  getFavoriteItem(name: string): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({
      has: this.editorPage.locator(data.locators.fullName, { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит заголовок мапы в дереве "ECM MAPS" по пути имён.
   * @param path Имена узлов от корня до мапы.
   * @returns Локатор заголовка узла.
   */
  getTreeTitle(path: string[]): Locator {
    return this.getTreeNode(path).locator(':scope > .menu-item-name');
  }

  /**
   * Читает список профилей корня Cal ID страницей 500: в PUBLIC больше 100 записей, и источник копии
   * не попадает в первую сотню.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  override async readProfileList(
    folder: 'public' | 'draft',
  ): Promise<Array<{ id: number; name: string }>> {
    const path = data.buildList(folder);
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Выполняет Preconditions: вход техником A, черновая копия, ECU Editor с открытой копией и мапа
   * "Torque to Fuel Qty (EOM0)" в "Favorites".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    // После "Create" окна "Create editable copy" редактор сразу открывает копию в этой же вкладке.
    await this.createCaseDraft();
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    await this.checkElementCount(this.editStatus, 1);
    await this.selectMap(data.favoriteMap.path, data.favoriteMap.name);
    await this.addOpenedMapToFavorites();
    this.favoriteSet = true;
  }

  /**
   * Исключает мапу EOM0 из "Favorites", если её добавил этот прогон: звезда в заголовке открытой мапы
   * (снятие стенд выполняет запросом DELETE к адресу favorite).
   */
  async removeFavoriteIfSet(): Promise<void> {
    if (!this.favoriteSet) return;
    const { name, path } = data.favoriteMap;
    // Смена фильтра дерева закрывает открытую мапу, а в режиме "Favorites" дерево "ECM MAPS" скрыто.
    if (!(await this.openedMapName.filter({ hasText: formatExactText(name) }).isVisible())) {
      await this.selectMapFilter(data.filters.allMaps);
      await this.selectMap(path, name);
    }
    const saved = this.startEditorApiWait('DELETE', `${data.api.favorite}${this.caseDraftId}/`);
    await this.clickSlowly(this.favoriteStar);
    await this.checkEqual((await saved()).ok(), true, 'исключение из Favorites принято стендом');
    await this.checkClass(this.favoriteStar, /\bdisabled\b/);
    this.favoriteSet = false;
  }

  /**
   * Переключает фильтр дерева мап на указанный режим.
   * @param filter Пункт фильтра: "All maps" или "Favorites".
   */
  async selectMapFilter(filter: string): Promise<void> {
    await this.clickSlowly(this.mapFilterButton);
    await this.clickSlowly(this.getMapFilterItem(filter));
  }

  /**
   * Вводит запрос в поиск мап посимвольно: редактор фильтрует дерево по событиям клавиатуры, а не по
   * программной подстановке значения.
   * @param query Поисковый запрос.
   */
  async fillMapSearch(query: string): Promise<void> {
    await this.waitForEditorElement(this.mapSearchInput);
    this.searchTyped = true;
    await test.step(`Заполнить поле поиска мап посимвольно [запрос=${query}]`, () =>
      this.mapSearchInput.pressSequentially(query));
    await this.checkValue(this.mapSearchInput, query);
  }

  /**
   * Очищает поиск мап: пустое значение и клавиша Backspace, по которой редактор снимает фильтр.
   */
  async clearMapSearch(): Promise<void> {
    if (!this.searchTyped) return;
    await this.fill(this.mapSearchInput, '');
    await this.press(this.mapSearchInput, 'Backspace');
    await this.checkValue(this.mapSearchInput, '');
    this.searchTyped = false;
  }

  /**
   * Читает состояние фильтра дерева мап после поиска: узлы, скрытые поиском, получают display: none
   * (сами или через предка). Ждёт, пока фильтр скроет часть мап, затем считает мапы одним проходом DOM.
   * @param pattern Совпадение имени мапы с запросом.
   * @returns Число мап всего, не скрытых поиском, совпадающих по имени и совпадающих среди не скрытых.
   */
  async readTreeFilterState(pattern: RegExp): Promise<TreeFilterState> {
    const arg = { source: pattern.source, flags: pattern.flags };
    return test.step(`Прочитать состояние фильтра дерева мап [запрос=${pattern}]`, async () => {
      // Если фильтр не сработает, ожидание истечёт, а проверки 1.1 покажут фактическое состояние дерева.
      await this.editorPage
        .waitForFunction(hasFilteredTreeNode, undefined, { timeout: data.filterTimeoutMs })
        .catch(() => undefined);
      return this.editorPage.evaluate(countTreeFilter, arg);
    });
  }

  /**
   * Раскрывает в дереве путь до мапы, не открывая саму мапу.
   * @param path Имена узлов от корня до мапы.
   */
  async expandMapPath(path: string[]): Promise<void> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    for (let depth = 1; depth < path.length; depth += 1) {
      const node = this.getTreeNode(path.slice(0, depth));
      await this.expandTreeNode(
        node.locator(':scope > .menu-item-name'),
        node.locator('[id$="_groups"]').first(),
      );
    }
  }

  /**
   * Читает видимый текст записей "Favorites".
   * @returns Тексты видимых записей.
   */
  async readVisibleFavoriteTexts(): Promise<string[]> {
    return test.step(`Прочитать видимые записи избранного [локатор=${this.visibleFavoriteItems}]`, async () =>
      (await this.visibleFavoriteItems.allInnerTexts()).map((text) =>
        text.replace(/\s+/g, ' ').trim(),
      ));
  }

  /**
   * Выполняет Cleanup: очистка поиска, исключение EOM0 из "Favorites", "Exit", удаление копии;
   * ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.clearMapSearch(),
      () => this.removeFavoriteIfSet(),
      () => super.cleanUpCase(),
    ]);
  }

  /**
   * Сценарий AA-900745-001: поиск "Torque" показывает совпадающие мапы среди всех мап и в "Favorites".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapSearch({
    mapSearchPage: page,
    expectedResult,
  }: MapSearchFixtures): Promise<void> {
    const { expected, favoriteMap } = data;

    // Шаг 1: "Torque" в поиске мап раздела "All maps".
    await page.selectMapFilter(data.filters.allMaps);
    await page.fillMapSearch(data.query);

    // 1.1 — мапы с "Torque" в названии отображаются среди всех мап, остальное дерево отфильтровано.
    const state = await page.readTreeFilterState(data.queryPattern);
    await page.checkMinimum(
      state.nameMatches,
      1,
      'мапы с "Torque" в названии есть в дереве',
      expected.allMaps,
    );
    await page.checkEqual(
      state.nameMatchesShown,
      state.nameMatches,
      'все мапы с "Torque" в названии остаются в выдаче поиска',
      expected.allMaps,
    );
    await page.checkBelow(
      state.shown,
      state.total,
      'поиск скрыл несовпадающие мапы',
      expected.allMaps,
    );
    await page.expandMapPath(favoriteMap.path);
    const treeTitle = page.getTreeTitle(favoriteMap.path);
    await page.checkVisibility(treeTitle, expected.allMaps);
    await page.checkText(
      treeTitle.locator(data.locators.highlight),
      data.highlightText,
      expected.allMaps,
    );

    // Шаг 2: "Torque" в поиске мап раздела "Favorites" (поле общее — запрос вводится заново).
    await page.clearMapSearch();
    await page.showFavorites();
    await page.fillMapSearch(data.query);

    // 2.1 — мапы с "Torque" в названии отображаются среди мап в "Favorites".
    const favorite = page.getFavoriteItem(favoriteMap.name);
    await page.checkVisibility(favorite, expected.favorites);
    await page.checkText(
      favorite.locator(data.locators.highlight),
      data.highlightText,
      expected.favorites,
    );
    await page.checkElementCount(
      page.favoritesNotFound.filter({ visible: true }),
      0,
      expected.favorites,
    );
    const texts = await page.readVisibleFavoriteTexts();
    await page.checkContains(texts, favoriteMap.name, 'видимые мапы Favorites', expected.favorites);
    await page.checkEqual(
      texts.filter((text) => !data.queryPattern.test(text)).join('; '),
      '',
      'видимые мапы Favorites без "Torque" в названии',
      expectedResult,
    );
  }
}

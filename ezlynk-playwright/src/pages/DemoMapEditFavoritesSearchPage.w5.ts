import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  DEMO_MAP_EDIT_FAVORITES_SEARCH as data,
  type CaseMap,
} from '../testdata/demoMapEditFavoritesSearch.js';
import { expect } from '../ui/failureEvidence.js';
import { DemoIdNotFoundPage } from './DemoIdNotFoundPage.w5-1.js';

type DemoMapEditFavoritesSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/demoMapEditFavoritesSearchFixtures.w5.js').test>[2]
>[0];

/** Записанное перед шагом 1 исходное значение первой ячейки мапы и признак отправленной правки. */
type CellEdit = { map: CaseMap; original: string; changed: boolean };

/** Результат правки первой ячейки мапы на шаге 1. */
type CellEditResult = { type: string; status: number; expectedText: string };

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
 * Прибавляет к отображаемому числу приращение и форматирует результат с тем же числом знаков после точки.
 * @param text Отображаемое значение ячейки.
 * @param increment Приращение.
 * @returns Новое значение в формате ячейки.
 */
function formatIncrementedValue(text: string, increment: number): string {
  const value = Number(text.trim());
  if (!Number.isFinite(value)) throw new Error(`Значение ячейки не число: "${text}"`);
  const decimals = text.trim().split('.')[1]?.length ?? 0;
  return (value + increment).toFixed(decimals);
}

/**
 * Находит в браузере id узлов дерева мап по пути имён от корня: один проход DOM вместо фильтров
 * локаторов (в группе "Axis" больше 500 узлов).
 * @param arg Имя корня дерева и путь имён узлов.
 * @param arg.root Текст заголовка корня дерева.
 * @param arg.path Имена узлов от корня до мапы.
 * @returns Числовые id узлов пути либо null, если дерево ещё не отрисовано.
 */
function findTreeNodeIds(arg: { root: string; path: string[] }): string[] | null {
  const root = [...document.querySelectorAll('.root-catalog')].find(
    (node) => node.querySelector('.nav-menu-header')?.textContent?.trim() === arg.root,
  );
  let node: Element | undefined = root;
  const ids: string[] = [];
  for (const name of arg.path) {
    const groups: Element | null | undefined = node?.querySelector('[id$="_groups"]');
    node = [...(groups?.children ?? [])].find(
      (child) =>
        child.classList.contains('catalog') &&
        child.querySelector(':scope > .menu-item-name .name-fullname')?.textContent?.trim() ===
          name,
    );
    const id = /^main_menu_(\d+)_catalog$/.exec(node?.id ?? '')?.[1];
    if (!id) return null;
    ids.push(id);
  }
  return ids;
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
 * Demo ECU-профиль техника A в "ECU EDITOR": создание через "+ New" → "View demo" корня Cal ID, дерево
 * мап, правка первой ячейки мап всех типов, избранное, фильтр дерева и поиск мап.
 * Тест работает только через UI: значения, звёзды, выдача поиска читаются с экрана, а тип мапы и статусы
 * сохранения — из ответов стенда на запросы, которые отправило само приложение (waitForResponse).
 * Demo-профиль открывается по адресу редактора после "Open"; Cleanup — только UI-действия кейса.
 */
export class DemoMapEditFavoritesSearchPage extends DemoIdNotFoundPage {
  /** Id demo-профиля из адреса ECU Editor. */
  private demoId: number | undefined;

  /** Прямая ссылка на demo-профиль — адрес "ECU EDITOR" после "Open". */
  private demoUrl: string | undefined;

  /** Записанные исходные значения изменяемых ячеек. */
  private readonly edits: CellEdit[] = [];

  /** Запрос введён в поиск мап этим прогоном. */
  private searchTyped = false;

  /** Мапа шага 2 добавлена в избранное этим прогоном. */
  private favoriteSet = false;

  /**
   * Возвращает id demo-профиля кейса.
   * @returns Идентификатор demo-профиля.
   */
  get caseDemoId(): number {
    if (this.demoId === undefined) throw new Error('Demo-профиль не создан');
    return this.demoId;
  }

  /**
   * Находит корень "ECM MAPS" дерева мап.
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.page.locator('.root-catalog').filter({
      has: this.page.locator('.nav-menu-header', { hasText: formatExactText(data.mapRoot) }),
    });
  }

  /**
   * Находит имя открытой мапы в её заголовке.
   * @returns Локатор имени мапы.
   */
  get openedMapName(): Locator {
    return this.page.locator(data.locators.mapName);
  }

  /**
   * Находит звезду избранного в заголовке открытой мапы; класс disabled — мапа не в избранном.
   * @returns Локатор звезды.
   */
  get mapStar(): Locator {
    return this.page.locator(data.locators.mapStar);
  }

  /**
   * Находит видимую первую ячейку таблицы открытой мапы.
   * @returns Локатор ячейки.
   */
  get firstCell(): Locator {
    return this.page.locator(data.locators.firstCell).filter({ visible: true });
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.page.locator(data.locators.adjustInput);
  }

  /**
   * Находит поле значения первого параметра открытой мапы-списка.
   * @returns Локатор поля ввода.
   */
  get firstParameterInput(): Locator {
    return this.page.locator(data.locators.firstParameterInput).filter({ visible: true }).first();
  }

  /**
   * Находит поле поиска мап левой секции редактора.
   * @returns Локатор поля поиска.
   */
  get mapSearchInput(): Locator {
    return this.page.locator(data.locators.search);
  }

  /**
   * Находит список "Favorites" дерева мап.
   * @returns Локатор контейнера избранного.
   */
  get favoritesList(): Locator {
    return this.page.locator(data.locators.favoritesList);
  }

  /**
   * Находит видимые записи списка "Favorites".
   * @returns Локатор видимых записей.
   */
  get visibleFavoriteItems(): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({ visible: true });
  }

  /**
   * Находит плейсхолдер "Nothing is found" списка "Favorites".
   * @returns Локатор плейсхолдера.
   */
  get favoritesNotFound(): Locator {
    return this.page.locator(data.locators.favoritesNotFound);
  }

  /**
   * Находит кнопку "Exit" в шапке ECU Editor.
   * @returns Локатор кнопки выхода.
   */
  get exitButton(): Locator {
    return this.page.locator(data.locators.exitButton);
  }

  /**
   * Находит пункт меню фильтра дерева мап по тексту.
   * @param text Текст пункта ("All maps" или "Favorites").
   * @returns Локатор пункта.
   */
  findMapFilterItem(text: string): Locator {
    return this.page.locator(data.locators.filterItem).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит заголовок узла дерева мап по его id.
   * @param id Числовой id узла.
   * @returns Локатор заголовка узла.
   */
  findTreeTitle(id: string): Locator {
    return this.page.locator(`#main_menu_${id}_title`);
  }

  /**
   * Находит запись мапы в списке "Favorites" по полному имени (во время поиска имя показано по частям).
   * @param name Имя мапы.
   * @returns Локатор записи.
   */
  findFavoriteItem(name: string): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({
      has: this.page.locator(data.locators.fullName, { hasText: formatExactText(name) }),
    });
  }

  /**
   * Нажимает элемент редактора с тайм-аутом загрузки: занятый загрузкой редактор под нагрузкой стенда
   * обрабатывает клик дольше тайм-аута метода по умолчанию.
   * @param locator Локатор элемента.
   */
  async clickEditorElement(locator: Locator): Promise<void> {
    await test.step(`Нажать элемент [локатор=${locator}, ожидание=${data.editorTimeoutMs}]`, () =>
      locator.click({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Дожидается элемента редактора с тайм-аутом загрузки.
   * @param locator Локатор элемента.
   */
  async waitForEditorElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента редактора [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Ставит ожидание ответа API редактора до действия, которое его вызывает.
   * @param method HTTP-метод.
   * @param prefix Начало пути запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startEditorResponseWait(method: string, prefix: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.editorTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа редактора [путь=${prefix}]`, () => pending);
  }

  /**
   * Создаёт demo-профиль в корне Cal ID: "+ New" → "View demo" → "Next" → первый общий baseline-профиль →
   * "Next" → первая конфигурация каждого модуля → "Next" → "Open"; записывает прямую ссылку.
   */
  async createCaseDemoProfile(): Promise<void> {
    await this.openPublicFolder();
    await this.click(this.newButton);
    await this.clickViewDemo();
    await this.waitForWizardLoaded();
    await this.clickNext();
    await this.waitFor(this.binaryItems.first());
    const names =
      await test.step(`Прочитать список baseline-профилей [локатор=${this.binaryItems}]`, () =>
        this.binaryItems.locator('.binary__name').allInnerTexts());
    const baseline = names.find((name) => !data.runBaselinePattern.test(name))?.trim();
    if (!baseline) throw new Error(`Нет общих baseline-профилей: ${names.join('; ')}`);
    const item = this.findBinaryItem(baseline);
    await this.click(item);
    await this.checkClass(item, /\bselected\b/);
    await this.clickNext();
    await this.checkText(
      this.wizardStepTitle,
      new RegExp(`^\\s*${data.stepTitles.configuration}\\s*$`, 'i'),
    );
    const sections = this.wizardStep.locator('.config');
    await this.waitFor(sections.first());
    for (let index = 0; index < (await sections.count()); index += 1) {
      const config = sections.nth(index).locator('.list-item._config').first();
      await this.click(config);
      await this.checkClass(config, /\bcheck\b/);
    }
    await this.clickNext();
    await this.checkText(
      this.wizardStepTitle,
      new RegExp(`^\\s*${data.stepTitles.viewDemo}\\s*$`, 'i'),
    );
    const opened = this.page.waitForURL((url) => url.pathname.startsWith(data.routes.ecuEditor), {
      timeout: data.editorTimeoutMs,
    });
    opened.catch(() => undefined);
    await this.click(this.findWizardButton('Open'));
    await test.step(`Дождаться открытия ECU Editor [путь=${data.routes.ecuEditor}]`, () => opened);
    const url = new URL(this.page.url());
    this.demoUrl = url.href;
    this.demoId = Number(url.pathname.slice(data.routes.ecuEditor.length));
    await this.checkEqual(
      Number.isInteger(this.demoId),
      true,
      'id demo-профиля в адресе редактора',
    );
  }

  /**
   * Открывает записанную прямую ссылку на demo-профиль, принимает DISCLAIMER и дожидается дерева мап.
   */
  async openDemoLink(): Promise<void> {
    if (!this.demoUrl) throw new Error('Прямая ссылка на demo-профиль не записана');
    await this.openRoute(this.demoUrl);
    const accept = this.disclaimer.locator('button').filter({ hasText: data.acceptButton });
    await this.waitForEditorElement(accept);
    await this.click(accept);
    await this.waitFor(this.disclaimer, 'detached');
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Выполняет Preconditions: вход техником A, demo-профиль, прямая ссылка открыта, DISCLAIMER принят.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.createCaseDemoProfile();
    await this.openDemoLink();
  }

  /**
   * Раскрывает узел дерева, если его группа скрыта: повторный клик по раскрытому узлу свернул бы его.
   * @param title Заголовок узла.
   * @param groups Контейнер дочерних узлов.
   */
  async expandTreeNode(title: Locator, groups: Locator): Promise<void> {
    await test.step(`Открыть узел дерева мап [локатор=${title}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click();
        await groups.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Раскрывает путь до мапы в дереве "ECM MAPS" и возвращает id узлов пути.
   * @param path Имена узлов от корня до мапы.
   * @returns Id узлов пути; последний — id мапы.
   */
  async expandMapPath(path: string[]): Promise<string[]> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    const handle = await test.step(`Прочитать id узлов дерева мап [путь=${path.join(' > ')}]`, () =>
      this.page.waitForFunction(
        findTreeNodeIds,
        { root: data.mapRoot, path },
        {
          timeout: data.editorTimeoutMs,
        },
      ));
    const ids = (await handle.jsonValue()) ?? [];
    for (const id of ids.slice(0, -1)) {
      await this.expandTreeNode(
        this.findTreeTitle(id),
        this.page.locator(`#main_menu_${id}_groups`),
      );
    }
    return ids;
  }

  /**
   * Переключает фильтр дерева мап на указанный режим.
   * @param filter Пункт фильтра: "All maps" или "Favorites".
   */
  async selectMapFilter(filter: string): Promise<void> {
    await this.clickEditorElement(this.page.locator(data.locators.filterButton));
    await this.clickEditorElement(this.findMapFilterItem(filter));
  }

  /**
   * Открывает мапу в дереве "ECM MAPS"; если включён режим "Favorites", сначала переключает на "All maps".
   * @param path Имена узлов от корня до мапы.
   * @param options Настройка readData ждёт GET данных мапы и возвращает её тип.
   * @returns Тип данных мапы из ответа стенда либо пустая строка без readData.
   */
  async openMap(path: string[], options: { readData?: boolean } = {}): Promise<string> {
    const name = path.at(-1) ?? '';
    if (await this.favoritesList.isVisible()) await this.selectMapFilter(data.filters.allMaps);
    const ids = await this.expandMapPath(path);
    const mapId = ids.at(-1) ?? '';
    const loaded = options.readData
      ? this.startEditorResponseWait('GET', `${data.api.mapValue}${this.caseDemoId}/${mapId}`)
      : undefined;
    const title = this.findTreeTitle(mapId);
    const header = this.openedMapName.filter({ hasText: formatExactText(name) });
    // Группа-список параметров (например "Regulator Control") при раскрытии сама открывается как мапа;
    // пока она грузится, клик по дочерней мапе теряется, и заголовок остаётся у группы — клик повторяется.
    await test.step(`Открыть мапу в дереве [мапа=${name}, локатор=${title}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeNodeTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    if (!loaded) return '';
    const body = (await (await loaded()).json()) as { type?: string };
    return body.type ?? '';
  }

  /**
   * Читает отображаемое значение первой ячейки открытой мапы.
   * @param map Мапа кейса.
   * @returns Значение первой ячейки таблицы или первого параметра.
   */
  async readFirstValue(map: CaseMap): Promise<string> {
    if (map.kind === 'parameter') {
      await this.waitForEditorElement(this.firstParameterInput);
      return test.step(`Прочитать значение первого параметра [мапа=${map.path.join(' > ')}]`, async () =>
        (await this.firstParameterInput.inputValue()).trim());
    }
    await this.waitForEditorElement(this.firstCell);
    return test.step(`Прочитать значение первой ячейки [мапа=${map.path.join(' > ')}]`, async () =>
      (await this.firstCell.innerText()).trim());
  }

  /**
   * Записывает значение в первую ячейку открытой мапы: ячейка таблицы и поле "Adjust" либо поле первого
   * параметра; правка сохраняется сразу. Ввод повторяется один раз, только если стенд ответил 5xx.
   * @param map Мапа кейса.
   * @param value Новое значение.
   * @returns HTTP-статус сохранения.
   */
  async saveFirstValue(map: CaseMap, value: string): Promise<number> {
    let status = 0;
    for (let attempt = 1; attempt <= data.saveAttempts; attempt += 1) {
      const saved = this.startEditorResponseWait('POST', `${data.api.mapValue}${this.caseDemoId}/`);
      if (map.kind === 'parameter') {
        await this.fill(this.firstParameterInput, value);
        await this.press(this.firstParameterInput, 'Enter');
      } else {
        await this.clickEditorElement(this.firstCell);
        await this.checkClass(this.firstCell, /\bsheet-map-cell-selected\b/);
        await this.fill(this.adjustInput, `=${value}`);
        await this.press(this.adjustInput, 'Enter');
      }
      status = (await saved()).status();
      if (status < 500) break;
    }
    return status;
  }

  /**
   * Выполняет шаг 1 для одной мапы: открыть, записать исходное значение первой ячейки, записать исходное
   * плюс 1.
   * @param map Мапа кейса.
   * @returns Тип данных мапы, HTTP-статус сохранения и ожидаемый текст ячейки.
   */
  async updateFirstValue(map: CaseMap): Promise<CellEditResult> {
    const type = await this.openMap(map.path, { readData: true });
    const original = await this.readFirstValue(map);
    const expectedText = formatIncrementedValue(original, data.increment);
    const edit: CellEdit = { map, original, changed: true };
    this.edits.push(edit);
    const status = await this.saveFirstValue(map, expectedText);
    return { type, status, expectedText };
  }

  /**
   * Проверяет значение первой ячейки открытой мапы.
   * @param map Мапа кейса.
   * @param expected Ожидаемый текст.
   * @param expectedResult Пункт Expected results.
   */
  async checkFirstValue(map: CaseMap, expected: string, expectedResult?: string): Promise<void> {
    if (map.kind === 'parameter')
      await this.checkValue(this.firstParameterInput, formatExactText(expected), expectedResult);
    else await this.checkText(this.firstCell, formatExactText(expected), expectedResult);
  }

  /**
   * Добавляет открытую мапу в избранное звездой её заголовка.
   * @returns Ответ стенда на добавление.
   */
  async addOpenedMapToFavorites(): Promise<Response> {
    // Preconditions: мапа не в избранном (demo-профиль создан этим тестом).
    await this.checkClass(this.mapStar, /\bdisabled\b/);
    const saved = this.startEditorResponseWait('PUT', `${data.api.favorite}${this.caseDemoId}/`);
    this.favoriteSet = true;
    await this.clickEditorElement(this.mapStar);
    return saved();
  }

  /**
   * Вводит запрос в поиск мап посимвольно: редактор фильтрует дерево по событиям клавиатуры.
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
   * Читает состояние фильтра дерева после поиска: ждёт, пока фильтр скроет часть мап, затем считает мапы.
   * @returns Число мап всего, не скрытых поиском, совпадающих по имени и совпадающих среди не скрытых.
   */
  async readTreeFilterState(): Promise<TreeFilterState> {
    const arg = { source: data.queryPattern.source, flags: data.queryPattern.flags };
    return test.step(`Прочитать состояние фильтра дерева мап [запрос=${data.query}]`, async () => {
      // Если фильтр не сработает, ожидание истечёт, а проверки 3.1 покажут фактическое состояние дерева.
      await this.page
        .waitForFunction(hasFilteredTreeNode, undefined, { timeout: data.filterTimeoutMs })
        .catch(() => undefined);
      return this.page.evaluate(countTreeFilter, arg);
    });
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
   * Исключает мапу шага 2 из избранного, если её добавил этот прогон: звезда заголовка (DELETE).
   */
  async removeFavoriteIfSet(): Promise<void> {
    if (!this.favoriteSet) return;
    const { name, path } = data.favoriteMap;
    // Смена фильтра дерева закрывает открытую мапу; в режиме "Favorites" дерево "ECM MAPS" скрыто.
    if (!(await this.openedMapName.filter({ hasText: formatExactText(name) }).isVisible()))
      await this.openMap(path);
    const removed = this.startEditorResponseWait(
      'DELETE',
      `${data.api.favorite}${this.caseDemoId}/`,
    );
    await this.clickEditorElement(this.mapStar);
    await this.checkEqual((await removed()).ok(), true, 'исключение из избранного принято стендом');
    await this.checkClass(this.mapStar, /\bdisabled\b/);
    this.favoriteSet = false;
  }

  /**
   * Возвращает в изменённые ячейки записанные исходные значения.
   */
  async restoreOriginalValues(): Promise<void> {
    await cleanUpAll(
      this.edits
        .filter((edit) => edit.changed)
        .map((edit) => async () => {
          const name = edit.map.path.at(-1) ?? '';
          if (!(await this.openedMapName.filter({ hasText: formatExactText(name) }).isVisible()))
            await this.openMap(edit.map.path);
          const status = await this.saveFirstValue(edit.map, edit.original);
          await this.checkEqual(status >= 200 && status < 300, true, `возврат значения ${name}`);
          await this.checkFirstValue(edit.map, edit.original);
          edit.changed = false;
        }),
    );
  }

  /**
   * Нажимает "Exit" в шапке ECU Editor и дожидается выхода из редактора.
   */
  async closeEditorWithExit(): Promise<void> {
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.ecuEditor)) return;
    const left = this.page.waitForURL((url) => !url.pathname.startsWith(data.routes.ecuEditor), {
      timeout: data.editorTimeoutMs,
    });
    left.catch(() => undefined);
    await this.clickEditorElement(this.exitButton);
    await test.step(`Дождаться выхода из ECU Editor [путь=${data.routes.ecuEditor}]`, () => left);
  }

  /**
   * Выполняет Cleanup: очистка поиска, исключение мапы из избранного, возврат значений ячеек, "Exit";
   * ошибка одного шага не пропускает следующие.
   */
  async cleanUpCase(): Promise<void> {
    if (this.demoId === undefined) return;
    const pending = this.favoriteSet || this.edits.some((edit) => edit.changed);
    // Если тест ушёл из редактора, а избранное или правки остались, редактор открывается по прямой ссылке.
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.ecuEditor)) {
      if (!pending) return;
      this.searchTyped = false;
      await this.openDemoLink();
    }
    await cleanUpAll([
      () => this.clearMapSearch(),
      () => this.removeFavoriteIfSet(),
      () => this.restoreOriginalValues(),
      () => this.closeEditorWithExit(),
    ]);
  }

  /**
   * Сценарий AA-900755-001: в demo-профиле мапы всех типов редактируются, мапа добавляется в избранное,
   * поиск "Torque" работает в "All maps" и "Favorites".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkDemoMapsFavoritesSearch({
    demoMapPage: page,
    expectedResult,
  }: DemoMapEditFavoritesSearchFixtures): Promise<void> {
    const { expected, favoriteMap } = data;

    // Шаг 1: по одной мапе каждого типа — первая ячейка = исходное + 1.
    for (const map of data.maps) {
      const result = await page.updateFirstValue(map);
      // 1.1 — мапа открыта для просмотра, тип мапы тот, что нужен, правка принята и отображается.
      await page.checkText(
        page.openedMapName,
        formatExactText(map.path.at(-1) ?? ''),
        expected.mapsEditable,
      );
      await page.checkEqual(
        result.type,
        map.type,
        'тип данных открытой мапы',
        expected.mapsEditable,
      );
      await page.checkEqual(
        result.status >= 200 && result.status < 300,
        true,
        `сохранение мапы ${map.type}, HTTP ${result.status}`,
        expected.mapsEditable,
      );
      await page.checkFirstValue(map, result.expectedText, expected.mapsEditable);
    }

    // Шаг 2: мапа "Torque axis Tq to Fuel Qty (EOM0)" — в избранное.
    await page.openMap(favoriteMap.path);
    const favoriteId = (await page.expandMapPath(favoriteMap.path)).at(-1) ?? '';
    const added = await page.addOpenedMapToFavorites();
    // 2.1 — звезда активна, мапа отмечена в дереве и есть в списке "Favorites".
    await page.checkEqual(
      added.ok(),
      true,
      'добавление в избранное принято стендом',
      expected.favoriteAdded,
    );
    await page.checkClass(page.mapStar, /^(?![\s\S]*\bdisabled\b)/, expected.favoriteAdded);
    await page.checkVisibility(
      page.findTreeTitle(favoriteId).locator('.favorite-button'),
      expected.favoriteAdded,
    );
    await page.selectMapFilter(data.filters.favorites);
    await page.checkVisibility(page.findFavoriteItem(favoriteMap.name), expected.favoriteAdded);

    // Шаг 3: "Torque" в поиске "All maps".
    await page.selectMapFilter(data.filters.allMaps);
    const ids = await page.expandMapPath(favoriteMap.path);
    await page.fillMapSearch(data.query);
    // 3.1 — в "All maps" видны все мапы с "Torque" в названии, остальные скрыты.
    const state = await page.readTreeFilterState();
    await page.checkMinimum(
      state.nameMatches,
      1,
      'мапы с "Torque" в названии',
      expected.searchResults,
    );
    await page.checkEqual(
      state.nameMatchesShown,
      state.nameMatches,
      'все мапы с "Torque" в названии остаются в выдаче',
      expected.searchResults,
    );
    await page.checkBelow(
      state.shown,
      state.total,
      'поиск скрыл несовпадающие мапы',
      expected.searchResults,
    );
    const treeTitle = page.findTreeTitle(ids.at(-1) ?? '');
    await page.checkVisibility(treeTitle, expected.searchResults);
    await page.checkText(
      treeTitle.locator(data.locators.highlight),
      data.highlightText,
      expected.searchResults,
    );

    // Шаг 3: "Torque" в поиске "Favorites" (поле общее — запрос вводится заново).
    await page.clearMapSearch();
    await page.selectMapFilter(data.filters.favorites);
    await page.fillMapSearch(data.query);
    // 3.1 — в "Favorites" видна мапа с "Torque" в названии.
    const favorite = page.findFavoriteItem(favoriteMap.name);
    await page.checkVisibility(favorite, expected.searchResults);
    await page.checkText(
      favorite.locator(data.locators.highlight),
      data.highlightText,
      expected.searchResults,
    );
    await page.checkElementCount(
      page.favoritesNotFound.filter({ visible: true }),
      0,
      expected.searchResults,
    );
    const texts = await page.readVisibleFavoriteTexts();
    await page.checkContains(
      texts,
      favoriteMap.name,
      'видимые мапы Favorites',
      expected.searchResults,
    );
    await page.checkEqual(
      texts.filter((text) => !data.queryPattern.test(text)).join('; '),
      '',
      'видимые мапы Favorites без "Torque" в названии',
      expectedResult,
    );
  }
}

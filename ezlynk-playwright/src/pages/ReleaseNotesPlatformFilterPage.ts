import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  RELEASE_NOTES_PLATFORM_FILTER as data,
  type ReleaseNotesTab,
} from '../testdata/releaseNotesPlatformFilter.js';
import { WebPageObject } from './WebPageObject.js';

type ReleaseNotesPlatformFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesPlatformFilterFixtures.js').test>[2]
>[0];

/** Первая страница списка вкладки: число записей и наличие параметра платформы в запросе. */
type ListState = { total: number; hasPlatformParam: boolean };

/** Состояние вкладки после загрузки всех записей. */
type TabState = {
  filterText: string;
  hasPlatformParam: boolean;
  rows: number;
  platforms: string[];
};

const ROW_SELECTOR = 'app-admin-release-notes-list app-table-body-row';

/** Вкладки и фильтр платформы раздела "Release Notes (What's New)" администратора. */
export class ReleaseNotesPlatformFilterPage extends WebPageObject {
  /** Платформа выбрана на вкладке CLOUD — Cleanup должен вернуть "All platforms". */
  private platformSelected = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки таблицы Release Notes.
   * @returns Локатор строк.
   */
  get noteRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит заголовок раздела.
   * @returns Локатор заголовка "Release Notes (What's New)".
   */
  get sectionTitle(): Locator {
    return this.page.locator('.top-bar-container__title', { hasText: data.sectionTitle });
  }

  /**
   * Находит выпадающий список платформ над таблицей.
   * @returns Локатор фильтра.
   */
  get platformFilter(): Locator {
    return this.page.locator('app-admin-release-notes-list .filters-item app-dropdown');
  }

  /**
   * Находит поле фильтра с текущим значением.
   * @returns Локатор поля фильтра.
   */
  get platformFilterField(): Locator {
    return this.platformFilter.locator('app-dropdown-match-filter');
  }

  /**
   * Находит значок очистки выбранной платформы.
   * @returns Локатор значка очистки.
   */
  get clearFilterIcon(): Locator {
    return this.platformFilterField.locator('img.clear-icon');
  }

  /**
   * Находит вкладку раздела по сегменту адреса.
   * @param tab Вкладка раздела.
   * @returns Локатор вкладки.
   */
  getTab(tab: ReleaseNotesTab): Locator {
    return this.page.locator(`a.tab[href$="/release-notes/${tab.path}"]`);
  }

  /**
   * Находит пункт выпадающего списка платформ по видимому названию.
   * @param name Название платформы.
   * @returns Локатор пункта.
   */
  getPlatformItem(name: string): Locator {
    return this.platformFilter
      .locator('app-dropdown-item')
      .filter({ has: this.page.getByText(name, { exact: true }) });
  }

  /**
   * Выполняет вход администратором AA (стартовая страница администратора — Firmware Versions).
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.timeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться стартовой страницы администратора [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.firmware), {
        timeout: data.timeoutMs,
      });
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, раздел "Release Notes (What's New)" со списком.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    // Боковое меню администратора при 1280 px перекрыто таблицей, поэтому раздел открывается по адресу.
    await test.step(`Открыть раздел Release Notes [путь=${data.routes.releaseNotes}]`, async () => {
      await this.page.goto(new URL(data.routes.releaseNotes, data.credentials.baseUrl).href, {
        timeout: data.timeoutMs,
      });
      await this.noteRows.first().waitFor({ timeout: data.timeoutMs });
    });
    await this.waitFor(this.sectionTitle);
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все записи вкладки.
   * @param total Число записей вкладки из ответа списка.
   */
  async loadAllRows(total: number): Promise<void> {
    for (
      let loaded = await this.noteRows.count();
      loaded < total;
      loaded = await this.noteRows.count()
    ) {
      const nextPage = this.page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname.startsWith(data.api.releaseNotesList) &&
          url.searchParams.get('skip') === String(loaded)
        );
      });
      await test.step(`Прокрутить список записей [загружено=${loaded}, всего=${total}]`, async () => {
        await this.noteRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        const response = await nextPage;
        if (!response.ok()) throw new Error(`Страница списка не загрузилась: ${response.status()}`);
        await this.noteRows.nth(loaded).waitFor();
      });
    }
  }

  /**
   * Нажимает элемент и ждёт, пока таблица покажет первую страницу списка вкладки из ответа на это нажатие.
   * @param locator Элемент, нажатие на который перезапрашивает список.
   * @param tab Вкладка, список которой запрашивается.
   * @returns Число записей списка и наличие параметра платформы в запросе.
   */
  async clickAndReadList(locator: Locator, tab: ReleaseNotesTab): Promise<ListState> {
    const listPath = `${data.api.releaseNotesList}${tab.path}`;
    const listRequest = this.page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.pathname === listPath && url.searchParams.get('skip') === '0';
    });
    await this.click(locator);
    return test.step(`Дождаться списка записей [вкладка=${tab.name}]`, async () => {
      const request = await listRequest;
      const response = await request.response();
      if (!response?.ok()) throw new Error(`Список записей не загрузился: ${response?.status()}`);
      const body = (await response.json()) as {
        countTotal: number;
        countFiltered: number | null;
        records: Array<{ versionName: string; platform: { displayName: string } }>;
      };
      const expected = body.records.map(
        (record) => `${record.versionName.trim()}|${record.platform.displayName.trim()}`,
      );
      // Сравнение версии и платформы: одинаковые версии встречаются у разных платформ.
      await this.page.waitForFunction(
        ({ selector, rows, platformIndex }) =>
          [...document.querySelectorAll(selector)]
            .map((row) => {
              const cells = row.querySelectorAll<HTMLElement>('app-table-body-cell');
              return `${cells[0]?.innerText.trim()}|${cells[platformIndex]?.innerText.trim()}`;
            })
            .join(',') === rows.join(','),
        { selector: ROW_SELECTOR, rows: expected, platformIndex: data.platformCellIndex },
        { timeout: data.timeoutMs },
      );
      return {
        total: body.countFiltered ?? body.countTotal,
        hasPlatformParam: new URL(request.url()).searchParams.has(data.platformParam),
      };
    });
  }

  /**
   * Открывает вкладку раздела и ждёт её список.
   * @param tab Вкладка раздела.
   * @returns Первая страница списка вкладки.
   */
  async openTab(tab: ReleaseNotesTab): Promise<ListState> {
    return this.clickAndReadList(this.getTab(tab), tab);
  }

  /**
   * Выбирает платформу в фильтре вкладки CLOUD и ждёт отфильтрованный список.
   * @param name Название платформы.
   * @returns Первая страница отфильтрованного списка.
   */
  async selectPlatform(name: string): Promise<ListState> {
    await this.click(this.platformFilterField);
    const item = this.getPlatformItem(name);
    await this.waitFor(item);
    this.platformSelected = true;
    return this.clickAndReadList(item, data.cloudTab);
  }

  /**
   * Читает текущее значение фильтра платформы.
   * @returns Текст поля фильтра.
   */
  async readFilterText(): Promise<string> {
    return test.step(`Прочитать значение фильтра [фильтр=${data.platformParam}]`, async () =>
      (await this.platformFilterField.innerText()).trim());
  }

  /**
   * Читает платформы всех строк таблицы.
   * @returns Тексты ячеек "Platform" в порядке строк.
   */
  async readPlatformCells(): Promise<string[]> {
    return test.step(`Прочитать ячейки столбца [столбец=${'Platform'}]`, async () =>
      this.noteRows.evaluateAll(
        (rows, index) =>
          rows.map(
            (row) =>
              (
                row.querySelectorAll('app-table-body-cell')[index] as HTMLElement | undefined
              )?.innerText.trim() ?? '',
          ),
        data.platformCellIndex,
      ));
  }

  /**
   * Подгружает все записи вкладки и читает состояние фильтра и платформ.
   * @param list Первая страница списка вкладки.
   * @returns Значение фильтра, параметр запроса, число строк и различные платформы.
   */
  async readTabState(list: ListState): Promise<TabState> {
    await this.loadAllRows(list.total);
    const platforms = await this.readPlatformCells();
    return {
      filterText: await this.readFilterText(),
      hasPlatformParam: list.hasPlatformParam,
      rows: platforms.length,
      platforms: [...new Set(platforms)].sort(),
    };
  }

  /**
   * Запрашивает в браузере число записей вкладки без фильтра платформы — независимую базу для сравнения.
   * @param tab Вкладка раздела.
   * @returns Общее число записей вкладки.
   */
  async readUnfilteredTotal(tab: ReleaseNotesTab): Promise<number> {
    const path = `${data.api.releaseNotesList}${tab.path}?skip=0&take=1`;
    return test.step(`Прочитать число записей без фильтра [вкладка=${tab.name}]`, async () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`Список записей не загрузился: ${response.status}`);
        const body = (await response.json()) as { countTotal: number };
        return body.countTotal;
      }, path));
  }

  /**
   * Проверяет данные кейса: на вкладке без фильтра есть записи нескольких платформ.
   * @param list Первая страница списка вкладки без фильтра.
   * @param tab Вкладка раздела.
   * @returns Число записей вкладки без фильтра.
   */
  async checkSeveralPlatforms(list: ListState, tab: ReleaseNotesTab): Promise<number> {
    const state = await this.readTabState(list);
    await this.checkMinimum(
      state.platforms.length,
      data.minPlatforms,
      `Платформы записей вкладки ${tab.name} без фильтра`,
    );
    return state.rows;
  }

  /**
   * Проверяет, что в отфильтрованном списке только выбранная платформа.
   * Проверка мягкая: расхождение не мешает проверить шаг 2.
   * @param list Первая страница отфильтрованного списка.
   * @param unfilteredRows Число записей вкладки до выбора платформы.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkFilteredList(
    list: ListState,
    unfilteredRows: number,
    expectedResult: string,
  ): Promise<void> {
    const state = await this.readTabState(list);
    const actual = { ...state, hasRows: state.rows > 0, narrowed: state.rows < unfilteredRows };
    const expected = {
      filterText: data.platform,
      hasPlatformParam: true,
      rows: list.total,
      platforms: [data.platform],
      hasRows: true,
      narrowed: true,
    };
    await this.recordCheck(
      `Проверить платформы записей [вкладка=${data.cloudTab.name}, платформа=${data.platform}]`,
      async () => {
        expect.soft(actual, expectedResult).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Cleanup: возвращает на вкладке CLOUD значение "All platforms", если платформа была выбрана.
   */
  async clearCloudFilter(): Promise<void> {
    if (!this.platformSelected) return;
    if (!new URL(this.page.url()).pathname.endsWith(`/${data.cloudTab.path}`)) {
      await this.openTab(data.cloudTab);
    }
    if ((await this.readFilterText()) !== data.allPlatforms) {
      await this.clickAndReadList(this.clearFilterIcon, data.cloudTab);
    }
    await this.checkText(this.platformFilterField, data.allPlatforms);
    this.platformSelected = false;
  }

  /**
   * Сценарий AA-901255-001: платформа на вкладке CLOUD, затем вкладка ELD APP.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkPlatformFilterPerTab({
    releaseNotesPlatformFilterPage: page,
    expectedResult,
  }: ReleaseNotesPlatformFilterFixtures): Promise<void> {
    // Шаг 1: CLOUD → "Technician portal" (1.1).
    const cloudRows = await page.checkSeveralPlatforms(
      await page.openTab(data.cloudTab),
      data.cloudTab,
    );
    const filtered = await page.selectPlatform(data.platform);
    await page.checkFilteredList(filtered, cloudRows, data.expected.filteredCloud);
    // Шаг 2: ELD APP без фильтра — все записи вкладки, записи нескольких платформ (2.1).
    const eldList = await page.openTab(data.eldTab);
    const eld = await page.readTabState(eldList);
    const eldTotal = await page.readUnfilteredTotal(data.eldTab);
    await page.checkDeepEqual(
      {
        filterText: eld.filterText,
        hasPlatformParam: eld.hasPlatformParam,
        rows: eld.rows,
        hasSeveralPlatforms: eld.platforms.length >= data.minPlatforms,
      },
      {
        filterText: data.allPlatforms,
        hasPlatformParam: false,
        rows: eldTotal,
        hasSeveralPlatforms: true,
      },
      `Вкладка ${data.eldTab.name}`,
      expectedResult,
    );
  }
}

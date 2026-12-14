import { test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import {
  ADMIN_CONFIGURATION_LIST_SORT as data,
  type ConfigurationSortColumn,
} from '../testdata/adminConfigurationListSort.js';
import { FirmwareAgentTabsPage } from './FirmwareAgentTabsPage.w6-1.js';

type AdminConfigurationListSortFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigurationListSortFixtures.w6.js').test>[2]
>[0];

/** Ответ списка конфигураций администратора: весь список одним ответом. */
const LIST_SCHEMA = z.object({
  records: z.array(z.object({ name: z.string(), type: z.string() })),
});

/** Строка списка конфигураций, как она видна на экране. */
type ConfigurationRow = { name: string; type: string };

/** Направление сортировки с индикатора заголовка; пустая строка — индикатора нет. */
type SortDirection = 'asc' | 'desc' | '';

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Состояние списка после нажатия заголовка. */
export type SortView = {
  activeColumns: string[];
  directionShown: boolean;
  /** Направление: в фактическом состоянии — с индикатора, в ожидаемом — из адреса страницы. */
  direction: SortDirection;
  urlSortBy: string;
  hasDistinctValues: boolean;
  unknownValues: string[];
  /** Соседние пары строк, нарушающие порядок столбца в направлении индикатора. */
  orderViolations: string[];
  /** Имена конфигураций без тех, что другие прогоны создали или удалили во время шага. */
  rowSet: string[];
};

const nameCollator = new Intl.Collator('en', { sensitivity: 'base' });

/**
 * Сравнивает две строки списка по значению столбца.
 * @param a Предыдущая строка.
 * @param b Следующая строка.
 * @param column Столбец сортировки.
 * @returns Отрицательное число, ноль или положительное — как в Array.sort.
 */
function compareRows(a: ConfigurationRow, b: ConfigurationRow, column: ConfigurationSortColumn) {
  if (column.sortBy === data.columns.type.sortBy)
    return data.typeOrder.indexOf(a.type) - data.typeOrder.indexOf(b.type);
  return nameCollator.compare(a.name, b.name);
}

/**
 * Находит соседние пары строк, стоящие не в порядке столбца.
 * @param rows Строки в порядке списка.
 * @param column Столбец сортировки.
 * @param direction Направление сортировки.
 * @returns Описания нарушающих пар.
 */
function findOrderViolations(
  rows: ConfigurationRow[],
  column: ConfigurationSortColumn,
  direction: SortDirection,
): string[] {
  const sign = direction === 'desc' ? -1 : 1;
  return rows
    .slice(1)
    .map((row, index) => [rows[index] as ConfigurationRow, row] as const)
    .filter(([previous, next]) => sign * compareRows(previous, next, column) > 0)
    .map(([previous, next]) => `${previous.name} (${previous.type}) → ${next.name} (${next.type})`);
}

/**
 * Убирает из набора имён конфигурации, которые появились или исчезли на стенде во время шага.
 * @param names Имена конфигураций.
 * @param churn Имена, изменённые параллельными прогонами.
 * @returns Отсортированный набор имён без изменённых.
 */
function filterStableNames(names: string[], churn: Set<string>): string[] {
  return names.filter((name) => !churn.has(name)).sort();
}

/**
 * Проверяет, что ответ — список конфигураций с сортировкой по столбцу.
 * @param response Ответ сервера.
 * @param sortBy Ключ сортировки столбца.
 * @returns true для GET списка с нужным sortBy.
 */
function isListResponse(response: Response, sortBy: string): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    url.searchParams.get('sortBy') === sortBy
  );
}

/** Вкладка "CONFIGURATIONS" администратора AA: сортировка списка конфигураций по столбцам. */
export class AdminConfigurationListSortPage extends FirmwareAgentTabsPage {
  /** Сортировка до шагов кейса (Preconditions); её возвращает Cleanup. */
  private initialSort: SortState = { sortBy: '', sortDir: '' };

  /** Сохранённые настройки таблиц до шагов кейса; null — записи не было. */
  private initialStorage: string | null = null;

  /** Имена конфигураций до шага 1 (исходный набор записей). */
  private initialNames: string[] = [];

  /**
   * Находит строки конфигураций (без блока "UNCONFIGURED CAL IDS").
   * @returns Локатор строк.
   */
  get configurationRows(): Locator {
    return this.page.locator('app-table-body-row:has(.configuration-list__name)');
  }

  /**
   * Находит ячейки заголовка списка.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-cell');
  }

  /**
   * Находит ячейку заголовка столбца по подписи.
   * @param column Столбец.
   * @returns Локатор ячейки заголовка.
   */
  getHeaderCell(column: ConfigurationSortColumn): Locator {
    return this.headerCells.filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${column.name}\\s*$`) }),
    });
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): SortState {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /**
   * Ждёт, пока на экране окажутся все строки из ответа списка, отправленного приложением.
   * @param page Вкладка браузера со списком.
   * @param response Ответ списка конфигураций.
   * @returns Направление сортировки из запроса.
   */
  static async waitForListOnScreen(page: Page, response: Response): Promise<string> {
    if (!response.ok()) throw new Error(`Список конфигураций не загрузился: ${response.status()}`);
    const requestedDir = new URL(response.url()).searchParams.get('sortDir') ?? '';
    const names = LIST_SCHEMA.parse(await response.json()).records.map(({ name }) => name);
    await page.waitForFunction(
      (expected) =>
        JSON.stringify(
          [
            ...document.querySelectorAll(
              'app-table-body-row:has(.configuration-list__name) .configuration-list__name',
            ),
          ].map((cell) => cell.textContent?.trim()),
        ) === JSON.stringify(expected),
      names,
      { timeout: data.loadTimeoutMs },
    );
    return requestedDir;
  }

  /**
   * Читает строки списка конфигураций на вкладке браузера.
   * @param rows Локатор строк конфигураций.
   * @returns Имена и типы в порядке списка.
   */
  static readRowsFrom(rows: Locator): Promise<ConfigurationRow[]> {
    return rows.evaluateAll((elements) =>
      elements.map((row) => {
        const cells = [...row.querySelectorAll('app-table-body-cell')];
        return {
          name: row.querySelector('.configuration-list__name')?.textContent?.trim() ?? '',
          type: (cells[1] as HTMLElement | undefined)?.innerText.trim() ?? '',
        };
      }),
    );
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" на странице и ждёт весь список на экране.
   * @param page Вкладка браузера.
   * @param route Путь вкладки (с параметрами сортировки или без).
   */
  static async openConfigurations(page: Page, route: string): Promise<void> {
    const listResponse = page.waitForResponse(
      (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === data.api.list,
      { timeout: data.loadTimeoutMs },
    );
    listResponse.catch(() => undefined);
    await page.goto(new URL(route, data.baseUrl).href, { timeout: data.loadTimeoutMs });
    await page.waitForURL((current) => current.searchParams.has('sortBy'), {
      timeout: data.loadTimeoutMs,
    });
    await AdminConfigurationListSortPage.waitForListOnScreen(page, await listResponse);
  }

  /**
   * Контрольный снимок списка: открывает вкладку "CONFIGURATIONS" в новой вкладке браузера и
   * читает строки с экрана; основная вкладка не меняется.
   * @returns Имена и типы конфигураций.
   */
  readRowsInNewTab(): Promise<ConfigurationRow[]> {
    const route = `${data.routes.configurations}?sortBy=${data.columns.name.sortBy}&sortDir=asc`;
    return test.step(`Прочитать список конфигураций в новой вкладке [путь=${route}]`, async () => {
      const tab = await this.page.context().newPage();
      try {
        await AdminConfigurationListSortPage.openConfigurations(tab, route);
        return await AdminConfigurationListSortPage.readRowsFrom(
          tab.locator('app-table-body-row:has(.configuration-list__name)'),
        );
      } finally {
        await tab.close();
      }
    });
  }

  /**
   * Preconditions: вход администратором, вкладка "CONFIGURATIONS" со списком; фиксирует исходную
   * сортировку, сохранённые настройки таблиц и набор конфигураций с экрана.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Открыть вкладку CONFIGURATIONS [путь=${data.routes.configurations}]`, () =>
      AdminConfigurationListSortPage.openConfigurations(this.page, data.routes.configurations));
    this.initialSort = this.readSortFromUrl();
    this.initialStorage = await this.page.evaluate(
      (key) => window.localStorage.getItem(key),
      data.storageKey,
    );
    const rows = await this.readRows();
    this.initialNames = rows.map(({ name }) => name);
    await test.step(`Запомнить исходную сортировку [sortBy=${this.initialSort.sortBy}, sortDir=${this.initialSort.sortDir}, конфигураций=${rows.length}]`, () => {
      if (!this.initialSort.sortBy || !this.initialSort.sortDir)
        throw new Error(`В адресе списка конфигураций нет сортировки: ${this.page.url()}`);
      if (
        new Set(rows.map(({ name }) => name)).size < 2 ||
        new Set(rows.map(({ type }) => type)).size < 2
      )
        throw new Error(
          'В списке конфигураций нет записей с различающимися "Configuration name" и "Type"',
        );
    });
  }

  /**
   * Нажимает заголовок столбца и ждёт список, отправленный этим нажатием, его строки на экране
   * и сортировку в адресе.
   * @param column Столбец.
   */
  async clickHeader(column: ConfigurationSortColumn): Promise<void> {
    const listResponse = this.page.waitForResponse((r) => isListResponse(r, column.sortBy), {
      timeout: data.loadTimeoutMs,
    });
    listResponse.catch(() => undefined);
    await this.click(this.getHeaderCell(column).locator('.cell.cursor-pointer'));
    await test.step(`Дождаться списка конфигураций после нажатия заголовка [столбец=${column.name}, sortBy=${column.sortBy}]`, async () => {
      const requestedDir = await AdminConfigurationListSortPage.waitForListOnScreen(
        this.page,
        await listResponse,
      );
      await this.page.waitForURL(
        (url) =>
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('sortDir') === requestedDir,
        { timeout: data.loadTimeoutMs },
      );
    });
  }

  /**
   * Читает направление с индикатора заголовка столбца.
   * @param column Столбец.
   * @returns asc — стрелка вверх, desc — вниз, пустая строка — индикатора нет.
   */
  async readDirection(column: ConfigurationSortColumn): Promise<SortDirection> {
    const indicator = this.getHeaderCell(column).locator('.sort-triangle .active-sorting');
    if ((await indicator.count()) === 0) return '';
    const classes = await this.getAttribute(indicator.first(), 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает названия столбцов с активным индикатором сортировки.
   * @returns Названия столбцов.
   */
  readActiveColumns(): Promise<string[]> {
    return test.step(`Прочитать столбцы с активной сортировкой [адрес=${this.page.url()}]`, () =>
      this.headerCells.evaluateAll((cells) =>
        cells
          .filter((cell) => cell.querySelector('.sort-triangle .active-sorting'))
          .map((cell) => cell.querySelector('.cell-name')?.textContent?.trim() ?? ''),
      ));
  }

  /**
   * Читает все строки списка конфигураций: имя и тип.
   * @returns Строки в порядке списка.
   */
  readRows(): Promise<ConfigurationRow[]> {
    return test.step(`Прочитать строки списка конфигураций [адрес=${this.page.url()}]`, () =>
      AdminConfigurationListSortPage.readRowsFrom(this.configurationRows));
  }

  /**
   * Нажимает заголовок и читает состояние списка.
   * @param column Столбец шага кейса.
   * @returns Фактическое состояние и ожидаемое.
   */
  async sortByColumn(
    column: ConfigurationSortColumn,
  ): Promise<{ view: SortView; expected: SortView }> {
    await this.clickHeader(column);
    const rows = await this.readRows();
    const direction = await this.readDirection(column);
    const activeColumns = await this.readActiveColumns();
    const url = this.readSortFromUrl();
    const snapshotNames = (await this.readRowsInNewTab()).map(({ name }) => name);
    const before = new Set(this.initialNames);
    const after = new Set(snapshotNames);
    const churn = new Set([
      ...this.initialNames.filter((name) => !after.has(name)),
      ...snapshotNames.filter((name) => !before.has(name)),
    ]);
    const values = rows.map((row) =>
      column.sortBy === data.columns.type.sortBy ? row.type : row.name,
    );
    return {
      view: {
        activeColumns,
        directionShown: direction !== '',
        direction,
        urlSortBy: url.sortBy,
        hasDistinctValues: new Set(values).size > 1,
        unknownValues: rows
          .map(({ type }) => type)
          .filter((type) => !data.typeOrder.includes(type)),
        orderViolations: findOrderViolations(rows, column, direction),
        rowSet: filterStableNames(
          rows.map(({ name }) => name),
          churn,
        ),
      },
      expected: {
        activeColumns: [column.name],
        directionShown: true,
        direction: url.sortDir === 'asc' || url.sortDir === 'desc' ? url.sortDir : '',
        urlSortBy: column.sortBy,
        hasDistinctValues: true,
        unknownValues: [],
        orderViolations: [],
        rowSet: filterStableNames(this.initialNames, churn),
      },
    };
  }

  /** Cleanup: нажимает исходный столбец, пока адрес не покажет исходную сортировку, и возвращает сохранённые настройки. */
  async restoreSort(): Promise<void> {
    const { sortBy, sortDir } = this.initialSort;
    if (!sortBy) return;
    const column = Object.values(data.columns).find((c) => c.sortBy === sortBy);
    if (!column) throw new Error(`Исходная сортировка ${sortBy} не относится к столбцам кейса`);
    for (let clicks = 0; clicks < data.maxRestoreClicks; clicks++) {
      const current = this.readSortFromUrl();
      if (current.sortBy === sortBy && current.sortDir === sortDir) break;
      await this.clickHeader(column);
    }
    const current = this.readSortFromUrl();
    if (current.sortBy !== sortBy || current.sortDir !== sortDir)
      throw new Error(
        `Cleanup: сортировка ${current.sortBy} ${current.sortDir}, ждали ${sortBy} ${sortDir}`,
      );
    await test.step(`Установить исходные настройки таблиц [ключ=${data.storageKey}, было=${this.initialStorage ?? 'нет'}]`, () =>
      this.page.evaluate(
        ({ key, value }) => {
          if (value === null) window.localStorage.removeItem(key);
          else window.localStorage.setItem(key, value);
        },
        { key: data.storageKey, value: this.initialStorage },
      ));
  }

  /**
   * Сценарий AA-901173-001: нажатия заголовков "Configuration name" и "Type" упорядочивают весь
   * список конфигураций по столбцу в направлении индикатора, набор записей не меняется.
   * @param fixtures Подготовленная вкладка "CONFIGURATIONS" и текст ожидаемого результата.
   */
  static async checkColumnSort({
    adminConfigurationListSortPage: page,
    expectedResult,
  }: AdminConfigurationListSortFixtures): Promise<void> {
    // Шаг 1: нажать заголовок "Configuration name".
    const name = await page.sortByColumn(data.columns.name);
    // 1.1: конфигурации упорядочены по "Configuration name" в выбранном направлении; набор записей не меняется.
    await page.checkDeepEqual(name.view, name.expected, data.expected.name);
    // Шаг 2: нажать заголовок "Type".
    const type = await page.sortByColumn(data.columns.type);
    // 2.1: конфигурации упорядочены по "Type" в выбранном направлении; набор записей не меняется.
    await page.checkDeepEqual(type.view, type.expected, data.expected.type, expectedResult);
  }
}

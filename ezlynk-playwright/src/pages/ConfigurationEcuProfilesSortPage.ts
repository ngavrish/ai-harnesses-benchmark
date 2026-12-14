import { test, type Locator, type Request } from '@playwright/test';
import {
  CONFIGURATION_ECU_PROFILES_SORT as data,
  type ProfilesSortColumn,
  type ProfilesSortDirection,
} from '../testdata/configurationEcuProfilesSort.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w7.js';

type ConfigurationEcuProfilesSortFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesSortFixtures.js').test>[2]
>[0];

/** Сортировка таблицы профилей: столбец и направление индикатора. */
type ProfilesSortState = { column: string; direction: ProfilesSortDirection };

/** Порция списка профилей из ответа API. */
type ProfilesListBody = { countTotal: number; records: Array<{ name: string }> };

/** Итог проверки порядка по одному столбцу. */
type ColumnSortSummary = {
  column: string;
  requestSortBy: string;
  requestSortDir: string;
  indicatorDirection: ProfilesSortDirection;
  allRowsLoaded: boolean;
  orderViolations: string[];
};

const nameCollator = new Intl.Collator('en', { sensitivity: 'base' });

/**
 * Сравнивает значения так, как их упорядочивает стенд: без учёта регистра, дефис и апостроф пропускаются.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareStandValues(left: string, right: string): number {
  return nameCollator.compare(
    left.replace(data.ignoredSortCharacters, ''),
    right.replace(data.ignoredSortCharacters, ''),
  );
}

/**
 * Находит пары соседних строк, нарушающие порядок в заданном направлении.
 * @param values Значения столбца в порядке строк таблицы.
 * @param direction Направление сортировки.
 * @returns Описания нарушений "№: левое > правое".
 */
function findOrderViolations(values: string[], direction: ProfilesSortDirection): string[] {
  const sign = direction === 'asc' ? 1 : -1;
  return values
    .slice(1)
    .map((value, index) => ({ index, left: values[index] ?? '', right: value }))
    .filter(({ left, right }) => sign * compareStandValues(left, right) > 0)
    .map(({ index, left, right }) => `${index}: "${left}" / "${right}"`);
}

/** Вкладка "ECU PROFILES" страницы конфигурации: сортировка таблицы профилей по столбцам. */
export class ConfigurationEcuProfilesSortPage extends ConfigurationCreationPage {
  /** Сортировка таблицы до шага 1 — её возвращает Cleanup. */
  private initialSort: ProfilesSortState | undefined;

  /**
   * Находит строки таблицы профилей конфигурации.
   * @returns Локатор строк.
   */
  get profileRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит последнюю хлебную крошку — название открытой конфигурации.
   * @returns Локатор крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item').last();
  }

  /**
   * Находит вкладку "ECU PROFILES (N)" страницы конфигурации.
   * @returns Локатор вкладки.
   */
  get ecuProfilesTab(): Locator {
    return this.page.locator('a.tab').filter({ hasText: data.ecuProfilesTabPattern });
  }

  /**
   * Находит нажимаемую часть заголовка столбца таблицы профилей.
   * @param column Столбец таблицы.
   * @returns Локатор заголовка.
   */
  getHeaderCell(column: ProfilesSortColumn): Locator {
    return this.page.locator('app-table-header-cell .cell.cursor-pointer').filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${column.name}\\s*$`) }),
    });
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param column Столбец таблицы.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(column: ProfilesSortColumn): Locator {
    return this.getHeaderCell(column).locator('.sort-triangle span.active-sorting');
  }

  /**
   * Подписывается на запрос списка профилей конфигурации.
   * @param skip Смещение порции.
   * @param sortBy Ключ сортировки; без него — любой.
   * @returns Ожидание запроса.
   */
  trackProfilesRequest(skip: number, sortBy?: string): Promise<Request> {
    const pathname = data.buildEcuProfilesApi(data.config.id);
    return this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === pathname &&
          url.searchParams.get('skip') === String(skip) &&
          (sortBy === undefined || url.searchParams.get('sortBy') === sortBy)
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Дожидается ответа на запрос списка профилей и читает его тело.
   * @param pending Ожидание запроса, подписанное до действия.
   * @returns Запрос и тело ответа.
   */
  async readProfilesResponse(
    pending: Promise<Request>,
  ): Promise<{ request: Request; body: ProfilesListBody }> {
    const request = await pending;
    const response = await request.response();
    if (!response?.ok()) throw new Error(`Список профилей не загрузился: ${response?.status()}`);
    return { request, body: (await response.json()) as ProfilesListBody };
  }

  /**
   * Выполняет Preconditions: вход техником A, "Configurations", страница конфигурации Ford, вкладка
   * "ECU PROFILES"; записывает столбец и направление исходной сортировки.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    const firstPage = this.trackProfilesRequest(0);
    const route = data.buildEcuProfilesRoute(data.config.id);
    await test.step(`Открыть вкладку ECU PROFILES конфигурации [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, this.page.url()).href, { timeout: data.loadTimeoutMs });
    });
    await test.step(`Дождаться списка профилей [путь=${route}]`, async () => {
      await this.readProfilesResponse(firstPage);
    });
    await this.waitFor(this.profileRows.first());
    await this.checkText(this.lastBreadcrumb, data.config.name);
    await this.checkVisibility(this.ecuProfilesTab);
    this.initialSort = await this.readActiveSort();
  }

  /**
   * Читает активный столбец сортировки и направление по индикаторам заголовков.
   * @returns Столбец и направление.
   */
  async readActiveSort(): Promise<ProfilesSortState> {
    return test.step(`Прочитать сортировку таблицы профилей [столбцы=${data.columns.length}]`, async () => {
      await this.page
        .locator('app-table-header-cell .sort-triangle span.active-sorting')
        .first()
        .waitFor({ timeout: data.loadTimeoutMs });
      for (const column of data.columns) {
        if ((await this.getActiveIndicator(column).count()) === 0) continue;
        return { column: column.name, direction: await this.readDirection(column) };
      }
      throw new Error('В заголовках таблицы профилей нет активного индикатора сортировки');
    });
  }

  /**
   * Читает направление сортировки с индикатора заголовка.
   * @param column Столбец таблицы.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: ProfilesSortColumn): Promise<ProfilesSortDirection> {
    const indicator = this.getActiveIndicator(column);
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes(data.ascIndicatorClass) ? 'asc' : 'desc';
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока таблица покажет первую порцию из ответа на этот клик.
   * @param column Столбец таблицы.
   * @returns Направление из запроса и общее число профилей.
   */
  async clickHeader(column: ProfilesSortColumn): Promise<{ sortDir: string; total: number }> {
    const pending = this.trackProfilesRequest(0, column.sortBy);
    await this.click(this.getHeaderCell(column));
    return test.step(`Дождаться списка профилей [sortBy=${column.sortBy}]`, async () => {
      const { request, body } = await this.readProfilesResponse(pending);
      const names = body.records.map((record) => record.name.trim());
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body-row .profile-name-link')]
            .map((element) => element.textContent?.trim() ?? '')
            .join('\n') === expected.join('\n'),
        names,
        { timeout: data.loadTimeoutMs },
      );
      return {
        sortDir: new URL(request.url()).searchParams.get('sortDir') ?? '',
        total: body.countTotal,
      };
    });
  }

  /**
   * Подгружает прокруткой все профили порциями; общее число обновляется по каждому ответу.
   * @param initialTotal Общее число профилей из первого ответа.
   * @returns Признак, что подгружены все профили по последнему ответу.
   */
  async loadAllRows(initialTotal: number): Promise<boolean> {
    let total = initialTotal;
    let loaded = await this.profileRows.count();
    for (let pageIndex = 0; loaded < total && pageIndex < data.maxPages; pageIndex += 1) {
      const pending = this.trackProfilesRequest(loaded);
      const lastRow = this.profileRows.nth(loaded - 1);
      await this.performAction(`Прокрутить таблицу профилей [загружено=${loaded}]`, async () => {
        await lastRow.scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, 2000);
      });
      const { body } =
        await test.step(`Дождаться следующей порции профилей [skip=${loaded}]`, async () =>
          this.readProfilesResponse(pending));
      total = body.countTotal;
      if (body.records.length === 0) break;
      await this.waitFor(this.profileRows.nth(loaded));
      loaded = await this.profileRows.count();
      if (body.records.length < data.pageSize) break;
    }
    return loaded >= total;
  }

  /**
   * Читает значения столбца во всех строках таблицы.
   * @param column Столбец таблицы.
   * @returns Значения в порядке строк.
   */
  async readColumnValues(column: ProfilesSortColumn): Promise<string[]> {
    return test.step(`Прочитать значения столбца [столбец=${column.name}]`, async () =>
      this.profileRows.evaluateAll(
        (rows, selector) =>
          rows.map((row) => row.querySelector(selector)?.textContent?.trim() ?? ''),
        column.valueSelector,
      ));
  }

  /**
   * Нажимает заголовок столбца, подгружает весь список и проверяет порядок профилей
   * в направлении индикатора.
   * @param column Столбец таблицы (шаги 1–2 кейса для этого столбца).
   * @param expectedResult Пункт ожидаемого результата с номером.
   * @returns Итог проверки столбца.
   */
  async checkColumnSorting(
    column: ProfilesSortColumn,
    expectedResult: string,
  ): Promise<ColumnSortSummary> {
    const { sortDir, total } = await this.clickHeader(column);
    const allRowsLoaded = await this.loadAllRows(total);
    const direction = await this.readDirection(column);
    const values = await this.readColumnValues(column);
    const summary: ColumnSortSummary = {
      column: column.name,
      requestSortBy: column.sortBy,
      requestSortDir: sortDir,
      indicatorDirection: direction,
      allRowsLoaded,
      orderViolations: findOrderViolations(values, direction),
    };
    await this.checkDeepEqual(
      {
        requestSortDir: summary.requestSortDir,
        allRowsLoaded,
        emptyValues: values.filter((value) => value === '').length,
        differentValues: column.expectsDifferentValues
          ? new Set(values).size > 1
          : data.notRequired,
        orderViolations: summary.orderViolations,
      },
      {
        requestSortDir: direction,
        allRowsLoaded: true,
        emptyValues: 0,
        differentValues: column.expectsDifferentValues ? true : data.notRequired,
        orderViolations: [],
      },
      `Порядок профилей по столбцу ${column.name} (${direction}, строк ${values.length})`,
      expectedResult,
    );
    return summary;
  }

  /**
   * Cleanup: нажимает записанный столбец, пока индикатор не покажет записанное направление.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    const column = data.columns.find((item) => item.name === initial.column);
    if (!column) throw new Error(`Неизвестный исходный столбец сортировки: ${initial.column}`);
    let current = await this.readActiveSort();
    for (
      let attempt = 0;
      attempt < data.restoreClicksLimit &&
      (current.column !== initial.column || current.direction !== initial.direction);
      attempt += 1
    ) {
      await this.clickHeader(column);
      current = await this.readActiveSort();
    }
    await this.checkDeepEqual(current, initial, 'Исходная сортировка таблицы профилей');
  }

  /**
   * Сценарий AA-900645-001: заголовки сортируемых столбцов "Name" и "Cal ID" слева направо.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkEcuProfilesSorting({
    configurationEcuProfilesSortPage: page,
    expectedResult,
  }: ConfigurationEcuProfilesSortFixtures): Promise<void> {
    const [firstColumn, ...nextColumns] = data.columns;
    if (!firstColumn) throw new Error('Нет сортируемых столбцов таблицы профилей');
    // Шаги 1–2: первый слева сортируемый столбец (2.1).
    const summaries = [await page.checkColumnSorting(firstColumn, data.expected.columnSorted)];
    // Шаг 3: следующие сортируемые столбцы слева направо (3.1).
    for (const column of nextColumns) {
      summaries.push(await page.checkColumnSorting(column, data.expected.everyColumnSorted));
    }
    await page.checkDeepEqual(
      summaries.map((summary) => ({
        column: summary.column,
        sortedByColumn: summary.requestSortBy,
        sortedInIndicatorDirection:
          summary.requestSortDir === summary.indicatorDirection &&
          summary.orderViolations.length === 0,
      })),
      data.columns.map((column) => ({
        column: column.name,
        sortedByColumn: column.sortBy,
        sortedInIndicatorDirection: true,
      })),
      `Порядок профилей по каждому проверенному столбцу (${summaries.length})`,
      expectedResult,
    );
  }
}

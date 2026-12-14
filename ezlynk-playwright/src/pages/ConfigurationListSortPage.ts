import { expect, test, type Locator, type Response } from '@playwright/test';
import {
  CONFIGURATION_LIST_SORT as data,
  type ConfigurationSortColumn,
  type ConfigurationSortDirection,
} from '../testdata/configurationListSort.js';
import { ConfigurationListScrollPage } from './ConfigurationListScrollPage.js';

type ConfigurationListSortFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationListSortFixtures.js').test>[2]
>[0];

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Ответ порции списка конфигураций. */
type ConfigurationPortion = { countTotal: number; records: { name: string }[] };

const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });

/**
 * Сравнивает два значения столбца по возрастанию: имена — без учёта регистра, дефиса и апострофа,
 * Type и Module — по порядку значений из данных кейса.
 * @param column Столбец списка.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareColumnValues(column: ConfigurationSortColumn, left: string, right: string): number {
  const order = data.valueOrder[column.sortBy];
  if (order) return order.indexOf(left) - order.indexOf(right);
  return collator.compare(
    left.replace(data.ignoredNameCharacters, ''),
    right.replace(data.ignoredNameCharacters, ''),
  );
}

/**
 * Находит соседние пары строк, нарушающие порядок в заданном направлении.
 * @param column Столбец списка.
 * @param values Значения столбца в порядке строк.
 * @param direction Направление сортировки.
 * @returns Описания нарушений «строка N: A → B».
 */
function findOrderViolations(
  column: ConfigurationSortColumn,
  values: string[],
  direction: ConfigurationSortDirection,
): string[] {
  const sign = direction === 'asc' ? 1 : -1;
  return values.flatMap((value, index) => {
    const previous = values[index - 1];
    if (index === 0 || previous === undefined) return [];
    return sign * compareColumnValues(column, previous, value) > 0
      ? [`строка ${index + 1}: ${previous} → ${value}`]
      : [];
  });
}

/** Страница "Configurations" техника: сортировка списка по заголовкам столбцов. */
export class ConfigurationListSortPage extends ConfigurationListScrollPage {
  /** Сортировка списка до теста — её возвращает Cleanup. */
  private initialSort: SortState | undefined;

  /**
   * Находит нажимаемую часть заголовка столбца по видимому названию.
   * @param name Название столбца.
   * @returns Локатор заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page.locator('app-table-header-cell .cell.cursor-pointer').filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
    });
  }

  /**
   * Ожидает ответ порции списка конфигураций с заданной сортировкой.
   * @param sortBy Ключ сортировки запроса.
   * @param skip Смещение порции; без него — любая порция.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackPortion(sortBy: string, skip?: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          url.searchParams.get('sortBy') === sortBy &&
          (skip === undefined || url.searchParams.get('skip') === String(skip))
        );
      },
      { timeout: data.loadTimeoutMs },
    );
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
   * Выполняет Preconditions: вход техником A, страница "Configurations"; исходная сортировка
   * списка записывается для Cleanup.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await test.step(`Запомнить исходную сортировку списка [путь=${this.page.url()}]`, async () => {
      await this.page.waitForURL((url) => url.searchParams.has('sortBy'), {
        timeout: data.loadTimeoutMs,
      });
      this.initialSort = this.readSortFromUrl();
    });
  }

  /**
   * Дожидается, пока первые строки списка покажут имена из ответа первой порции.
   * @param names Имена первой порции в порядке ответа.
   */
  async waitForRenderedNames(names: string[]): Promise<void> {
    await test.step(`Дождаться строк списка из ответа [строк=${names.length}]`, async () => {
      await expect
        .poll(async () => (await this.readListedNames()).slice(0, names.length), {
          timeout: data.loadTimeoutMs,
        })
        .toEqual(names);
    });
  }

  /**
   * Прокручивает список вниз, пока не загружены все записи.
   * @param sortBy Ключ текущей сортировки.
   * @param countTotal Число записей по ответу первой порции.
   * @returns true, если строк в таблице не меньше числа записей последней порции.
   */
  async scrollToLoadAll(sortBy: string, countTotal: number): Promise<boolean> {
    let total = countTotal;
    return test.step(`Прокрутить список до загрузки всех записей [sortBy=${sortBy}, записей=${countTotal}]`, async () => {
      for (let portion = 0; portion < data.maxPortions; portion++) {
        const count = await this.configurationRows.count();
        if (count >= total) return true;
        const next = this.trackPortion(sortBy, count);
        await expect(async () => {
          await this.configurationRows.last().scrollIntoViewIfNeeded();
          await this.scrollByWheel(1);
          await expect(this.configurationRows).not.toHaveCount(count, {
            timeout: data.loadTimeoutMs / 6,
          });
        }).toPass({ timeout: data.loadTimeoutMs });
        const body = (await (await next).json()) as ConfigurationPortion;
        total = body.countTotal;
      }
      return (await this.configurationRows.count()) >= total;
    });
  }

  /**
   * Нажимает заголовок столбца, ждёт перерисовки списка и загружает все записи.
   * @param column Столбец списка (шаг кейса).
   * @returns Признак, что все записи загружены.
   */
  async clickHeaderAndLoadAll(column: ConfigurationSortColumn): Promise<boolean> {
    const first = this.trackPortion(column.sortBy, 0);
    await this.click(this.getHeaderCell(column.name));
    const response = await first;
    const body = (await response.json()) as ConfigurationPortion;
    const sortDir = new URL(response.url()).searchParams.get('sortDir') ?? '';
    await this.page.waitForURL(
      (url) =>
        url.searchParams.get('sortBy') === column.sortBy &&
        url.searchParams.get('sortDir') === sortDir,
      { timeout: data.loadTimeoutMs },
    );
    await this.waitForRenderedNames(body.records.map(({ name }) => name.trim()));
    return this.scrollToLoadAll(column.sortBy, body.countTotal);
  }

  /**
   * Читает направление сортировки по стрелке заголовка.
   * @param column Столбец списка.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: ConfigurationSortColumn): Promise<ConfigurationSortDirection> {
    const indicator = this.getHeaderCell(column.name).locator('.sort-triangle .active-sorting');
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes(data.ascendingIndicatorClass) ? 'asc' : 'desc';
  }

  /**
   * Читает значения столбца во всех строках списка.
   * @param column Столбец списка.
   * @returns Значения в порядке строк.
   */
  readColumnValues(column: ConfigurationSortColumn): Promise<string[]> {
    return test.step(`Прочитать значения столбца [столбец=${column.name}, ячейка=${column.cell}]`, () =>
      this.configurationRows.evaluateAll(
        (rows, cell) => rows.map((row) => row.querySelector(cell)?.textContent?.trim() ?? ''),
        column.cell,
      ));
  }

  /**
   * Нажимает заголовок столбца и проверяет порядок всех строк в направлении стрелки заголовка.
   * @param column Столбец списка (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: ConfigurationSortColumn, expectedResult: string): Promise<void> {
    const allLoaded = await this.clickHeaderAndLoadAll(column);
    const direction = await this.readDirection(column);
    const values = await this.readColumnValues(column);
    const order = data.valueOrder[column.sortBy];
    await this.checkDeepEqual(
      {
        ...this.readSortFromUrl(),
        allLoaded,
        severalValues: new Set(values).size > 1,
        unknownValues: order ? [...new Set(values)].filter((value) => !order.includes(value)) : [],
        orderViolations: findOrderViolations(column, values, direction),
      },
      {
        sortBy: column.sortBy,
        sortDir: direction,
        allLoaded: true,
        severalValues: true,
        unknownValues: [],
        orderViolations: [],
      },
      `Порядок строк по столбцу ${column.name} (${direction}, строк ${values.length})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: записывает исходную сортировку в сохранённые параметры таблицы (у сортировки по
   * умолчанию нет видимого заголовка) и открывает список заново.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    await test.step(`Установить исходную сортировку списка [sortBy=${initial.sortBy}, sortDir=${initial.sortDir}]`, () =>
      this.page.evaluate(
        ({ storage, sort }) => {
          const params = JSON.parse(localStorage.getItem(storage.key) ?? '{}') as Record<
            string,
            Record<string, unknown>
          >;
          params[storage.table] = { ...params[storage.table], ...sort };
          localStorage.setItem(storage.key, JSON.stringify(params));
        },
        { storage: data.storage, sort: initial },
      ));
    const listed = this.trackPortion(initial.sortBy, 0);
    await this.openRoute(new URL(this.page.url()).pathname);
    const response = await listed;
    const params = new URL(response.url()).searchParams;
    await this.checkDeepEqual(
      { sortBy: params.get('sortBy'), sortDir: params.get('sortDir') },
      initial,
      'Исходная сортировка списка конфигураций',
    );
  }

  /**
   * Сценарий AA-900629-001: заголовки "Configuration Name", "Type" и "Module" упорядочивают список.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkColumnsSorting({
    configurationListSortPage: page,
    expectedResult,
  }: ConfigurationListSortFixtures): Promise<void> {
    // Шаг 1: Configuration Name (1.1).
    await page.checkColumnSorting(data.columns.name, data.columns.name.expected);
    // Шаг 2: Type (2.1).
    await page.checkColumnSorting(data.columns.type, data.columns.type.expected);
    // Шаг 3: Module (3.1).
    await page.checkColumnSorting(data.columns.module, expectedResult);
  }
}

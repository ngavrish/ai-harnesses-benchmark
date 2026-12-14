import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as purchase } from '../testdata/autoLynkPurchase.js';
import {
  AUTO_LYNK_QUEUE_SORT as data,
  type QueueSortColumn,
  type QueueSortDirection,
  type QueueSortKey,
} from '../testdata/autoLynkQueueSort.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkQueueSortFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkQueueSortFixtures.js').test>[2]
>[0];

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Видимые значения строки очереди. */
type QueueRowText = { vin: string; capabilityTitle: string; autoShare: string };

/** Значение строки, по которому сравнивается порядок. */
type SortValue = number | string;

/** Ответ списка QUEUE: записи страницы и общее число записей. */
type QueueListBody = { countTotal: number; records: Array<{ value: string }> };

/**
 * Выбирает из строки значение, по которому сортирует столбец.
 * @param row Видимые значения строки.
 * @param sortBy Ключ сортировки столбца.
 * @returns VIN, тип линка ("Receive Only" / "Send & Receive") или признак Auto Share ON (1).
 */
function selectSortValue(row: QueueRowText, sortBy: QueueSortKey): SortValue {
  switch (sortBy) {
    case 'value':
      return row.vin;
    case 'queueType': {
      const capability = data.capabilityPattern.exec(row.capabilityTitle)?.groups?.capability;
      if (!capability) throw new Error(`Тип линка не найден в "${row.capabilityTitle}"`);
      return capability;
    }
    case 'isAutoSharingEnabled':
      return data.autoShareOnPattern.test(row.autoShare) ? 1 : 0;
  }
}

/**
 * Сравнивает два значения сортировки по возрастанию.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareSortValues(left: SortValue, right: SortValue): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * Упорядочивает копию значений в заданном направлении.
 * @param values Значения строк в порядке списка.
 * @param direction Направление сортировки.
 * @returns Новый упорядоченный массив.
 */
function sortValues(values: SortValue[], direction: QueueSortDirection): SortValue[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...values].sort((left, right) => sign * compareSortValues(left, right));
}

/** Вкладка "QUEUE" раздела "Auto Lynk": сортировка списка по столбцам. */
export class AutoLynkQueueSortPage extends AutoLynkPurchasePage {
  /**
   * Открывает вкладку "QUEUE" и расширяет период списка, чтобы в нём были VIN кейса, купленные
   * раньше последних 7 дней.
   */
  override async openQueue(): Promise<void> {
    await super.openQueue();
    await this.selectQueuePeriod();
  }

  /** Сортировка списка до теста — её возвращает Cleanup. */
  private initialSort: SortState | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовой странице QUEUE).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит строки списка QUEUE.
   * @returns Локатор строк.
   */
  get queueRows(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-body-row');
  }

  /**
   * Находит заголовок столбца QUEUE по видимому названию.
   * @param name Название столбца.
   * @returns Локатор нажимаемой части заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page
      .locator('app-auto-lynk-queue app-table-header-cell .cell.cursor-pointer')
      .filter({
        has: this.page.locator('.cell-name', { hasText: name }),
      });
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param name Название столбца.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(name: string): Locator {
    return this.getHeaderCell(name).locator('.sort-triangle span.active-sorting');
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "QUEUE" со списком; запоминает сортировку.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.waitFor(this.queueRows.first());
    this.initialSort =
      await test.step(`Запомнить исходную сортировку [путь=${purchase.routes.queue}]`, async () =>
        this.readSortFromUrl());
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
   * Нажимает заголовок столбца и ждёт, пока список покажет первую страницу из ответа на этот клик.
   * @param column Столбец списка.
   * @returns Общее число записей списка.
   */
  async clickHeader(column: QueueSortColumn): Promise<number> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === purchase.api.queueList &&
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: purchase.loginTimeoutMs },
    );
    await this.click(this.getHeaderCell(column.name));
    return test.step(`Дождаться списка QUEUE [sortBy=${column.sortBy}]`, async () => {
      const response = await (await listRequest).response();
      if (!response?.ok()) throw new Error(`Список QUEUE не загрузился: ${response?.status()}`);
      const body = (await response.json()) as QueueListBody;
      const values = body.records.map((record) => record.value);
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-auto-lynk-queue app-table-body-row .item-value')]
            .map((element) => element.querySelector('.value')?.textContent?.trim() ?? '')
            .join(',') === expected.join(','),
        values,
      );
      return body.countTotal;
    });
  }

  /**
   * Подгружает прокруткой все записи списка порциями по одной странице.
   * @param total Общее число записей из ответа списка.
   */
  async loadAllRows(total: number): Promise<void> {
    let loaded = await this.queueRows.count();
    while (loaded < total) {
      const skip = String(loaded);
      const nextPage = this.page.waitForRequest(
        (request) => {
          const url = new URL(request.url());
          return url.pathname === purchase.api.queueList && url.searchParams.get('skip') === skip;
        },
        { timeout: purchase.loginTimeoutMs },
      );
      const lastRow = this.queueRows.nth(loaded - 1);
      await this.performAction(`Прокрутить список QUEUE [загружено=${skip}]`, async () => {
        await lastRow.scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, 2000);
      });
      await test.step(`Дождаться следующей страницы QUEUE [skip=${skip}]`, async () => {
        await (await nextPage).response();
      });
      await this.waitFor(this.queueRows.nth(loaded));
      loaded = await this.queueRows.count();
    }
  }

  /**
   * Читает направление сортировки с индикатора заголовка.
   * @param column Столбец списка.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: QueueSortColumn): Promise<QueueSortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает видимые значения всех строк списка.
   * @returns VIN, подсказка значка "Lynk Capability" и текст "Auto Share Profiles" каждой строки.
   */
  async readRows(): Promise<QueueRowText[]> {
    return test.step(`Прочитать строки QUEUE [путь=${purchase.routes.queue}]`, async () =>
      this.queueRows.evaluateAll((elements) =>
        elements.map((row) => ({
          vin: row.querySelector('.item-value .value')?.textContent?.trim() ?? '',
          capabilityTitle:
            row.querySelector('app-lynk-capability-icon img')?.getAttribute('title') ?? '',
          autoShare:
            (row.querySelector('.auto-sharing') as HTMLElement | null)?.innerText.trim() ?? '',
        })),
      ));
  }

  /**
   * Нажимает заголовок столбца и проверяет порядок всех записей в направлении индикатора.
   * @param column Столбец списка (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: QueueSortColumn, expectedResult: string): Promise<void> {
    const total = await this.clickHeader(column);
    await this.loadAllRows(total);
    const direction = await this.readDirection(column);
    const rows = await this.readRows();
    const values = rows.map((row) => selectSortValue(row, column.sortBy));
    const vins = rows.map((row) => row.vin);
    await this.checkDeepEqual(
      {
        sortBy: this.readSortFromUrl().sortBy,
        sortDir: this.readSortFromUrl().sortDir,
        prepVins: data.prepVins.filter((vin) => vins.includes(vin)),
        hasDifferentValues: new Set(values).size > 1,
        values,
      },
      {
        sortBy: column.sortBy,
        sortDir: direction,
        prepVins: data.prepVins,
        hasDifferentValues: true,
        values: sortValues(values, direction),
      },
      `Порядок записей QUEUE по столбцу ${column.name} (${direction}, строк ${rows.length})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: нажимает исходный столбец, пока адрес не вернётся к исходной сортировке.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    const column = [...data.leadingColumns, data.autoShareColumn].find(
      (item) => item.sortBy === initial.sortBy,
    );
    if (!column) throw new Error(`Неизвестный исходный столбец сортировки: ${initial.sortBy}`);
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (current.sortBy === initial.sortBy && current.sortDir === initial.sortDir) return;
      await this.clickHeader(column);
    }
    await this.checkDeepEqual(this.readSortFromUrl(), initial, 'Исходная сортировка QUEUE');
  }

  /**
   * Сценарий AA-900894-001: заголовки "VIN / Agent SN", "Lynk Capability", "Auto Share Profiles".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkQueueSorting({
    autoLynkQueueSortPage: page,
    expectedResult,
  }: AutoLynkQueueSortFixtures): Promise<void> {
    // Шаги 1–2: VIN / Agent SN (1.1), Lynk Capability (2.1).
    for (const column of data.leadingColumns) {
      await page.checkColumnSorting(column, column.expected);
    }
    // Шаг 3: Auto Share Profiles (3.1).
    await page.checkColumnSorting(data.autoShareColumn, expectedResult);
  }
}

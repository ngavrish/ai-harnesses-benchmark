import { test, type Locator } from '@playwright/test';
import {
  SHARED_BY_ME_SORT as data,
  type ShareSortColumn,
  type ShareSortDirection,
} from '../testdata/sharedByMeSort.js';
import { SharedByMeTechnicianSharesPage } from './SharedByMeTechnicianSharesPage.js';

type SharedByMeSortFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeSortFixtures.js').test>[2]
>[0];

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Ответ списка шар техника B на запрос с сортировкой. */
type ShareListBody = { countTotal: number; records: Array<{ name: string }> };

/** Видимые значения строки Cal ID. */
type ShareRowText = { calId: string; count: number };

/** Значение строки, по которому сравнивается порядок. */
type SortValue = number | string;

/** Селектор ячеек Cal ID списка шар — для ожидания отрисовки внутри браузера. */
const CAL_ID_CELL_SELECTOR = 'app-sharing-cal-id-list app-table-body-row .calid';

const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });

/**
 * Сравнивает два значения сортировки по возрастанию: Cal ID — коллатором, счётчики — численно.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareSortValues(left: SortValue, right: SortValue): number {
  if (typeof left === 'string' && typeof right === 'string') return collator.compare(left, right);
  return Number(left) - Number(right);
}

/**
 * Упорядочивает копию значений в заданном направлении (равные значения сохраняют порядок строк).
 * @param values Значения строк в порядке списка.
 * @param direction Направление сортировки.
 * @returns Новый упорядоченный массив.
 */
function sortValues(values: SortValue[], direction: ShareSortDirection): SortValue[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...values].sort((left, right) => sign * compareSortValues(left, right));
}

/** Список шар техника B на вкладке "SHARED BY ME" техника A: сортировка по заголовкам столбцов. */
export class SharedByMeSortPage extends SharedByMeTechnicianSharesPage {
  /** Сортировка списка до теста — её возвращает Cleanup. */
  private initialSort: SortState | undefined;

  /**
   * Находит заголовок столбца списка шар по видимому названию.
   * @param name Название столбца.
   * @returns Локатор нажимаемой части заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-header-cell .cell.cursor-pointer')
      .filter({
        has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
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
   * Формирует путь API списка шар техника B.
   * @returns Путь GET списка шар без параметров.
   */
  buildShareListPath(): string {
    return `${data.api.sharedByMeList}/${this.getTechnicianRecord().companyId}`;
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
   * Ждёт, пока ячейки Cal ID списка покажут ровно названия из ответа (отрисовка отстаёт от ответа).
   * @param names Названия Cal ID в порядке ответа.
   */
  async waitForRenderedCalIds(names: string[]): Promise<void> {
    await test.step(`Дождаться строк списка шар из ответа [строк=${names.length}, локатор=${this.calIdCells}]`, async () => {
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll(selector)]
            .map((element) => element.textContent?.trim() ?? '')
            .join('\n') === expected.join('\n'),
        { selector: CAL_ID_CELL_SELECTOR, expected: names },
        { timeout: data.loadTimeoutMs },
      );
    });
  }

  /**
   * Выполняет Preconditions после открытия списка шар техника B: проверяет, что данные различают порядок,
   * запоминает исходную сортировку для Cleanup и приводит список к сортировке подготовки (Cal ID desc).
   * Меньше двух строк, повторяющиеся Cal ID или счётчики, Cal ID не из Test Data, неразличимые порядки
   * шагов 1 и 2 либо список не на одной странице — невыполненное предусловие.
   */
  async rememberInitialSort(): Promise<void> {
    const shares = this.getTechnicianShares();
    await this.waitForRenderedCalIds(shares.records.map((share) => share.name.trim()));
    await test.step(`Запомнить исходную сортировку списка шар [путь=${data.routes.sharedByMe}, api=${this.buildShareListPath()}]`, async () => {
      const records = shares.records.map((share) => ({
        name: share.name.trim(),
        count: share.ecuProfileCount,
      }));
      if (records.length < data.minRows)
        throw new Error(`Предусловие не выполнено: строк в списке шар — ${records.length}`);
      if (records.length !== shares.countTotal)
        throw new Error(
          `Предусловие не выполнено: на странице ${records.length} строк из ${shares.countTotal}`,
        );
      const names = records.map((record) => record.name);
      if (new Set(names).size !== records.length)
        throw new Error('Предусловие не выполнено: Cal ID в списке шар повторяются');
      if (new Set(records.map((record) => record.count)).size !== records.length)
        throw new Error('Предусловие не выполнено: счётчики профилей в списке шар повторяются');
      if ([...names].sort().join('\n') !== data.sharedCalIds.join('\n'))
        throw new Error(`Предусловие не выполнено: Cal ID в списке шар — ${names.join(', ')}`);
      // Порядки шагов 1 и 2 должны различаться, иначе проверка не отличит перерисовку от старых строк.
      const calIdAsc = sortValues(names, 'asc').join('\n');
      const calIdDesc = sortValues(names, 'desc').join('\n');
      const countAsc = [...records]
        .sort((left, right) => compareSortValues(left.count, right.count))
        .map((record) => record.name)
        .join('\n');
      if (calIdAsc === calIdDesc || countAsc === calIdAsc)
        throw new Error(
          'Предусловие не выполнено: данные списка шар не различают порядки сортировки',
        );
      await this.page.waitForURL((url) => url.searchParams.has('sortBy'), {
        timeout: data.loadTimeoutMs,
      });
      this.initialSort = this.readSortFromUrl();
    });
    // Перед шагом 1 список приводится к Cal ID desc (см. data.prepSort).
    const { sortBy, sortDir } = data.prepSort;
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (current.sortBy === sortBy && current.sortDir === sortDir) break;
      await this.clickHeader(data.calIdColumn);
    }
    await test.step(`Дождаться сортировки подготовки [sortBy=${sortBy}, sortDir=${sortDir}]`, async () => {
      const current = this.readSortFromUrl();
      if (current.sortBy !== sortBy || current.sortDir !== sortDir)
        throw new Error(
          `Предусловие не выполнено: сортировка списка шар — ${current.sortBy} ${current.sortDir}`,
        );
    });
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока адрес и строки списка покажут ответ на этот клик.
   * @param column Столбец списка.
   * @returns Тело ответа списка шар.
   */
  async clickHeader(column: ShareSortColumn): Promise<ShareListBody> {
    const listPath = this.buildShareListPath();
    // Слушатель запроса подключается до нажатия, чтобы не пропустить запрос списка.
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === listPath &&
          url.searchParams.get('sortBy') === column.sortBy
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    const [request] = await Promise.all([listRequest, this.click(this.getHeaderCell(column.name))]);
    return test.step(`Дождаться списка шар техника B [api=${listPath}, sortBy=${column.sortBy}]`, async () => {
      const response = await request.response();
      if (!response?.ok()) throw new Error(`Список шар не загрузился: HTTP ${response?.status()}`);
      const body = (await response.json()) as ShareListBody;
      const requestSortDir = new URL(request.url()).searchParams.get('sortDir') ?? '';
      // Адрес страницы обновляется вместе с запросом; ждём его, чтобы сверить адрес с индикатором.
      await this.page.waitForURL(
        (url) =>
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('sortDir') === requestSortDir,
        { timeout: data.loadTimeoutMs },
      );
      await this.waitForRenderedCalIds(body.records.map((record) => record.name.trim()));
      return body;
    });
  }

  /**
   * Читает направление сортировки с индикатора заголовка.
   * @param column Столбец списка.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: ShareSortColumn): Promise<ShareSortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает Cal ID и счётчик профилей во всех строках списка.
   * @returns Значения строк в порядке списка.
   */
  async readShareRows(): Promise<ShareRowText[]> {
    const rows =
      await test.step(`Прочитать строки списка шар [локатор=${this.calIdRows}]`, async () =>
        this.calIdRows.evaluateAll((elements) =>
          elements.map((row) => ({
            calId: row.querySelector('.calid')?.textContent?.trim() ?? '',
            count: row.querySelector('.calid-count')?.textContent?.trim() ?? '',
          })),
        ));
    return rows.map((row) => {
      const match = data.profileCountPattern.exec(row.count);
      if (!match?.[1])
        throw new Error(`Неожиданный счётчик профилей Cal ID ${row.calId}: "${row.count}"`);
      return { calId: row.calId, count: Number(match[1]) };
    });
  }

  /**
   * Нажимает заголовок столбца и проверяет порядок строк в направлении индикатора.
   * @param column Столбец списка (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: ShareSortColumn, expectedResult: string): Promise<void> {
    const body = await this.clickHeader(column);
    const direction = await this.readDirection(column);
    const rows = await this.readShareRows();
    const values: SortValue[] = rows.map((row) =>
      column.sortBy === 'calid' ? row.calId : row.count,
    );
    const urlSort = this.readSortFromUrl();
    await this.checkDeepEqual(
      {
        sortBy: urlSort.sortBy,
        sortDir: urlSort.sortDir,
        rows: rows.length,
        // Подготовка (Cal ID desc) делает порядок до клика неверным для направления, которое стенд
        // выбирает при клике, поэтому неперерисованный список не пройдёт сравнение значений.
        values,
      },
      {
        sortBy: column.sortBy,
        sortDir: direction,
        rows: body.countTotal,
        values: sortValues(values, direction),
      },
      `Порядок строк списка шар по столбцу ${column.name} (${direction})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: нажимает исходный столбец, пока адрес не вернётся к исходной сортировке.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    const column = [data.calIdColumn, data.sharedProfilesColumn].find(
      (item) => item.sortBy === initial.sortBy,
    );
    if (!column) throw new Error(`Неизвестный исходный столбец сортировки: ${initial.sortBy}`);
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (current.sortBy === initial.sortBy && current.sortDir === initial.sortDir) return;
      await this.clickHeader(column);
    }
    await this.checkDeepEqual(this.readSortFromUrl(), initial, 'Исходная сортировка списка шар');
  }

  /**
   * Сценарий AA-900843-001: заголовки "Cal ID" и "Shared Profiles" списка шар техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkSharesSorting({
    sharedByMeSortPage: page,
    expectedResult,
  }: SharedByMeSortFixtures): Promise<void> {
    // Шаг 1: Cal ID (1.1).
    await page.checkColumnSorting(data.calIdColumn, data.calIdColumn.expected);
    // Шаг 2: Shared Profiles (2.1).
    await page.checkColumnSorting(data.sharedProfilesColumn, expectedResult);
  }
}

import { expect, test, type Locator } from '@playwright/test';
import { z } from 'zod';
import {
  ADMIN_CCPA_COLUMN_SORT as data,
  type CcpaSortColumn,
} from '../testdata/adminCcpaColumnSort.js';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.w5-1.js';
import { AdminCcpaMenuPage } from './AdminCcpaMenuPage.w5.js';

type AdminCcpaColumnSortFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCcpaColumnSortFixtures.w5.js').test>[2]
>[0];

/** Направление сортировки по индикатору заголовка; none — столбец не активен. */
type SortDirection = 'asc' | 'desc' | 'none';

/** Ответ GET /api/admin/ccpa: общее число заявок и записи страницы. */
const CCPA_PAGE_SCHEMA = z.object({
  countTotal: z.number().int(),
  records: z.array(
    z.object({
      name: z
        .string()
        .nullish()
        .transform((value) => value ?? ''),
      email: z
        .string()
        .nullish()
        .transform((value) => value ?? ''),
      version: z.string(),
    }),
  ),
});

const ROW_SELECTOR = 'app-ccpa-request app-table-body-row';

/** Дата заявки в таблице: "11/18/26 10:10 AM". */
const DATE_PATTERN =
  /^(?<month>\d{2})\/(?<day>\d{2})\/(?<year>\d{2}) (?<hour>\d{1,2}):(?<minute>\d{2}) (?<period>AM|PM)$/u;

/**
 * Сравнение текстов так, как упорядочивает сервер (проверено на всех заявках стенда в обе стороны):
 * без учёта регистра, дефис и апостроф не учитываются, пробелы в конце строки не значимы.
 */
const TEXT_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });

/**
 * Переводит дату ячейки "Date" вида "11/18/26 10:10 AM" в число с точностью до минуты.
 * @param text Текст ячейки "Date".
 * @returns Дата в миллисекундах (UTC) или NaN, если формат не распознан.
 */
export function parseRequestDate(text: string): number {
  const groups = DATE_PATTERN.exec(text.replace(/\s+/gu, ' '))?.groups;
  if (!groups) return Number.NaN;
  const hour12 = Number(groups.hour) % 12;
  const hour = groups.period === 'PM' ? hour12 + 12 : hour12;
  return Date.UTC(
    2000 + Number(groups.year),
    Number(groups.month) - 1,
    Number(groups.day),
    hour,
    Number(groups.minute),
  );
}

/**
 * Приводит текст ячейки "Name"/"Email" к виду для сравнения.
 * @param text Текст ячейки.
 * @returns Текст без дефисов, апострофов и концевых пробелов.
 */
function normalizeText(text: string): string {
  return text.replace(/[-']/gu, '').trimEnd();
}

/**
 * Сравнивает два значения ячеек столбца по возрастанию.
 * @param column Столбец таблицы.
 * @param left Первая ячейка.
 * @param right Вторая ячейка.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareCells(column: CcpaSortColumn, left: string, right: string): number {
  if (column.sortBy === 'date')
    return (parseRequestDate(left) || 0) - (parseRequestDate(right) || 0);
  return TEXT_COLLATOR.compare(normalizeText(left), normalizeText(right));
}

/** Таблица заявок "Do Not Sell My Personal Info" администратора: сортировка по столбцам. */
export class AdminCcpaColumnSortPage extends AdminCcpaMenuPage {
  /**
   * Находит строки таблицы заявок.
   * @returns Локатор строк.
   */
  get requestRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит нажимаемую часть заголовка столбца по видимому названию.
   * @param name Название столбца.
   * @returns Локатор заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page.locator('app-ccpa-request app-table-header-cell .cell.cursor-pointer').filter({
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
   * Выполняет Preconditions: вход администратором, страница заявок CCPA ("Date" по убыванию),
   * первая страница отрисована; по всему списку заявок проверяет Test Data — разные даты,
   * имена и Email (самые новые заявки могут принадлежать одному пользователю).
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    const { baseUrl } = ADMIN_CCPA_MENU.credentials;
    const route = `${ADMIN_CCPA_MENU.routes.ccpaRequests}?sortBy=${data.defaultSort.sortBy}&sortDir=${data.defaultSort.sortDir}`;
    await test.step(`Открыть страницу заявок CCPA [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, baseUrl).href, {
        timeout: ADMIN_CCPA_MENU.loginTimeoutMs,
      });
    });
    await this.waitFor(this.requestRows.first());
    await this.waitFor(this.globalLoading, 'detached');
    const url = new URL(data.api.ccpaList, baseUrl);
    url.search = new URLSearchParams({
      sortBy: data.defaultSort.sortBy,
      sortDir: data.defaultSort.sortDir,
      skip: '0',
      take: String(data.preconditionTake),
    }).toString();
    const records =
      await test.step(`Прочитать список заявок [путь=${data.api.ccpaList}, take=${data.preconditionTake}]`, async () => {
        const response = await this.page.request.get(url.href);
        if (!response.ok()) throw new Error(`Список заявок не загрузился: ${response.status()}`);
        return CCPA_PAGE_SCHEMA.parse(await response.json()).records;
      });
    const distinctValues = {
      [data.dateColumn.name]: new Set(records.map((record) => record.version.slice(0, 16))).size,
      [data.nameColumn.name]: new Set(records.map((record) => record.name)).size,
      [data.emailColumn.name]: new Set(records.map((record) => record.email)).size,
    };
    for (const [column, distinct] of Object.entries(distinctValues)) {
      await test.step(`Проверить данные кейса [столбец=${column}, разных=${distinct}, минимум=${data.minRequestsCount}]`, () => {
        if (distinct < data.minRequestsCount)
          throw new Error(
            `Preconditions не выполнены: в столбце "${column}" ${distinct} разных значений, а кейсу нужно не меньше ${data.minRequestsCount}`,
          );
      });
    }
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): { sortBy: string; sortDir: string } {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока таблица покажет первую страницу ответа на этот клик.
   * @param column Столбец таблицы.
   * @returns Общее число заявок из ответа списка.
   */
  async sortByColumn(column: CcpaSortColumn): Promise<number> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === data.api.ccpaList &&
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.listTimeoutMs },
    );
    await this.click(this.getHeaderCell(column.name));
    return test.step(`Дождаться списка заявок [sortBy=${column.sortBy}]`, async () => {
      const response = await (await listRequest).response();
      if (!response?.ok()) throw new Error(`Список заявок не загрузился: ${response?.status()}`);
      const body = CCPA_PAGE_SCHEMA.parse(await response.json());
      const expectedRows = body.records.map((record) => `${record.name}|${record.email}`.trim());
      // Таблица перерисована, когда её строки совпадают с первой страницей ответа на клик.
      // Длинный текст ячейка обрезает ("…developme..."), полный — только в атрибуте title.
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll(selector)]
            .map((row) =>
              [...row.querySelectorAll('app-table-body-cell')]
                .slice(1, 3)
                .map(
                  (cell) =>
                    cell.querySelector('.truncated-text[title]')?.getAttribute('title') ??
                    cell.querySelector('.truncated-text-inner')?.textContent ??
                    '',
                )
                .join('|')
                .trim(),
            )
            .join('\n') === expected.join('\n'),
        { selector: ROW_SELECTOR, expected: expectedRows },
        { timeout: data.listTimeoutMs },
      );
      return body.countTotal;
    });
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все заявки.
   * @param total Число заявок из ответа списка.
   */
  async loadAllRows(total: number): Promise<void> {
    let stalled = 0;
    for (
      let loaded = await this.requestRows.count();
      loaded < total;
      loaded = await this.requestRows.count()
    ) {
      // Подгрузка срабатывает на событие прокрутки; прокрутка во время загрузки предыдущей
      // страницы теряется, поэтому ждём роста числа строк, а не ответа с конкретным skip.
      const grew =
        await test.step(`Прокрутить список заявок [загружено=${loaded}, всего=${total}]`, async () => {
          await this.requestRows.last().scrollIntoViewIfNeeded();
          // Колесо прокручивает элемент под курсором — ставим курсор на таблицу.
          await this.requestRows.last().hover();
          await this.page.mouse.wheel(0, data.scrollStepPx);
          return this.page
            .waitForFunction(
              ({ selector, count }) => document.querySelectorAll(selector).length > count,
              { selector: ROW_SELECTOR, count: loaded },
              { timeout: data.pageLoadTimeoutMs },
            )
            .then(
              () => true,
              () => false,
            );
        });
      stalled = grew ? 0 : stalled + 1;
      if (stalled >= data.scrollAttempts)
        throw new Error(
          `Бесконечная прокрутка не подгрузила заявки: загружено ${loaded} из ${total} после ${stalled} прокруток`,
        );
    }
  }

  /**
   * Читает направление сортировки с индикатора заголовка столбца.
   * @param column Столбец таблицы.
   * @returns asc, если активная стрелка направлена вверх, desc — вниз, none — столбец не активен.
   */
  async readColumnDirection(column: CcpaSortColumn): Promise<SortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    const active =
      await test.step(`Прочитать индикатор сортировки [столбец=${column.name}]`, async () =>
        indicator.count());
    if (active === 0) return 'none';
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает ячейки столбца во всех загруженных строках: дату — видимым текстом,
   * "Name"/"Email" — полным текстом (атрибут title обрезанной ячейки; ведущие пробелы значимы).
   * @param column Столбец таблицы.
   * @returns Тексты ячеек в порядке строк.
   */
  async readColumnCells(column: CcpaSortColumn): Promise<string[]> {
    return test.step(`Прочитать ячейки столбца [столбец=${column.name}]`, async () =>
      this.requestRows.evaluateAll(
        (rows, { index, isDate }) =>
          rows.map((row) => {
            const cell = row.querySelectorAll('app-table-body-cell')[index] as
              HTMLElement | undefined;
            if (!cell) return '';
            if (isDate) return cell.innerText.trim();
            // Обрезанный длинный текст ("…developme...") — полный только в атрибуте title.
            return (
              cell.querySelector('.truncated-text[title]')?.getAttribute('title') ??
              cell.querySelector('.truncated-text-inner')?.textContent ??
              ''
            );
          }),
        { index: column.cellIndex, isDate: column.sortBy === 'date' },
      ));
  }

  /**
   * Нажимает заголовок столбца, подгружает все заявки и одной проверкой сверяет индикатор,
   * сортировку в адресе и порядок ячеек в направлении индикатора (равные соседи допустимы).
   * Проверка мягкая: расхождение одного столбца не мешает проверить следующие шаги.
   * @param column Столбец таблицы (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: CcpaSortColumn, expectedResult: string): Promise<void> {
    const total = await this.sortByColumn(column);
    await this.loadAllRows(total);
    const direction = await this.readColumnDirection(column);
    const cells = await this.readColumnCells(column);
    const urlSort = this.readSortFromUrl();
    const sign = direction === 'desc' ? -1 : 1;
    // Стабильная сортировка сохраняет порядок равных значений.
    const sorted = [...cells].sort((left, right) => sign * compareCells(column, left, right));
    const unparsedDates =
      column.sortBy === 'date' ? cells.filter((text) => Number.isNaN(parseRequestDate(text))) : [];
    await this.recordCheck(
      `Проверить порядок заявок [столбец=${column.name}, направление=${direction}, заявок=${total}]`,
      async () => {
        const actual = {
          indicatorActive: direction !== 'none',
          sortBy: urlSort.sortBy,
          sortDir: urlSort.sortDir,
          allRowsLoaded: cells.length >= total,
          hasDistinctValues: new Set(cells).size > 1,
          unparsedDates,
          cells,
        };
        const expected = {
          indicatorActive: true,
          sortBy: column.sortBy,
          sortDir: direction,
          allRowsLoaded: true,
          hasDistinctValues: true,
          unparsedDates: [],
          cells: sorted,
        };
        expect.soft(actual, expectedResult).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Cleanup: нажимает заголовок "Date", пока сортировка не вернётся к "Date" по убыванию.
   */
  async restoreDefaultSort(): Promise<void> {
    const dateColumn = data.dateColumn;
    // Подготовка не дошла до страницы заявок — сортировку не меняли, возвращать нечего.
    const headerShown =
      await test.step(`Прочитать заголовок столбца [столбец=${dateColumn.name}]`, async () =>
        this.getHeaderCell(dateColumn.name).count());
    if (headerShown === 0) return;
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (
        current.sortBy === data.defaultSort.sortBy &&
        current.sortDir === data.defaultSort.sortDir
      )
        return;
      await this.sortByColumn(dateColumn);
    }
    await this.checkDeepEqual(
      this.readSortFromUrl(),
      data.defaultSort,
      'Исходная сортировка заявок CCPA',
    );
  }

  /**
   * Сценарий AA-901266-001: заголовки "Date" (1.1), "Name" (2.1), "Email" (3.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkRequestsColumnSorting({
    adminCcpaColumnSortPage: page,
    expectedResult,
  }: AdminCcpaColumnSortFixtures): Promise<void> {
    // Шаг 1: Date (1.1).
    await page.checkColumnSorting(data.dateColumn, data.dateColumn.expected);
    // Шаг 2: Name (2.1).
    await page.checkColumnSorting(data.nameColumn, data.nameColumn.expected);
    // Шаг 3: Email (3.1).
    await page.checkColumnSorting(data.emailColumn, expectedResult);
  }
}

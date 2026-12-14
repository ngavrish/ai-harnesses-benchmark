import { test, type Locator, type Request } from '@playwright/test';
import { z } from 'zod';
import { APPS_DEFAULT_SORT, type AppsSortDirection } from '../testdata/appsDefaultSort.js';
import { APPS_RELEASE_DATE_SORT as data } from '../testdata/appsReleaseDateSort.js';
import { AppsDefaultSortPage, sortDates, type ReleaseDate } from './AppsDefaultSortPage.js';

type AppsReleaseDateSortFixtures = Parameters<
  Parameters<typeof import('../testdata/appsReleaseDateSortFixtures.js').test>[2]
>[0];

/** Первая порция списка версий вкладки "APPS": общее число и версии записей в порядке ответа. */
const LIST_PORTION_SCHEMA = z.object({
  countTotal: z.number().int(),
  records: z.array(
    z.object({
      versionNumber: z.object({ versionName: z.string(), versionCode: z.number().int() }),
    }),
  ),
});

/** Состояние списка после нажатия заголовка: индикатор, адрес и строки целиком. */
type ListState = {
  /** Направление с индикатора заголовка "Release Date" (пустая строка — индикатора нет). */
  direction: AppsSortDirection | '';
  /** Ключ сортировки из адреса страницы. */
  sortBy: string;
  /** Направление сортировки из адреса страницы. */
  sortDir: string;
  /** Даты релиза строк в порядке списка. */
  dates: ReleaseDate[];
  /** Строки списка: версия и дата релиза. */
  rows: string[];
};

/**
 * Проверяет, что запрос — первая порция списка версий "APPS", отсортированного по дате релиза.
 * Направление не фильтруется: его проверяют шаги 1.1/2.1, а не ожидание.
 * @param request Запрос браузера.
 * @returns true для GET списка с sortBy=releaseDate и skip=0.
 */
function isReleaseDateFirstPortion(request: Request): boolean {
  const url = new URL(request.url());
  return (
    request.method() === 'GET' &&
    url.pathname === APPS_DEFAULT_SORT.api.list &&
    url.searchParams.get('sortBy') === data.sortBy &&
    (url.searchParams.get('skip') ?? '0') === '0'
  );
}

/**
 * Определяет направление, противоположное заданному.
 * @param direction Направление сортировки шага 1.
 * @returns Противоположное направление; пустая строка, если направление не определено.
 */
function getOppositeDirection(direction: AppsSortDirection | ''): AppsSortDirection | '' {
  if (direction === '') return '';
  return direction === 'asc' ? 'desc' : 'asc';
}

/** Вкладка "APPS": сортировка списка версий нажатием заголовка "Release Date". */
export class AppsReleaseDateSortPage extends AppsDefaultSortPage {
  /**
   * Находит заголовок столбца "Release Date".
   * @returns Локатор ячейки заголовка.
   */
  get releaseDateHeader(): Locator {
    return this.headerCells.filter({
      has: this.page.locator('.cell-name', {
        hasText: new RegExp(`^\\s*${APPS_DEFAULT_SORT.releaseDateColumn}\\s*$`, 'u'),
      }),
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "APPS" приложения "EZ LYNK ELD";
   * в списке не меньше трёх версий с попарно различными датами релиза.
   */
  async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.loadAllRows();
    const dates = await this.readReleaseDates();
    const distinct = new Set(dates.map(({ time }) => time)).size;
    await test.step(`Проверить данные кейса [приложение=${APPS_DEFAULT_SORT.applicationName}, версий=${dates.length}, различных_дат=${distinct}]`, () => {
      if (dates.length < data.minDistinctDates || distinct !== dates.length)
        throw new Error(
          `Preconditions: у "${APPS_DEFAULT_SORT.applicationName}" ${dates.length} версий и ${distinct} различных дат релиза, нужно не меньше ${data.minDistinctDates} версий с попарно различными датами`,
        );
    });
  }

  /**
   * Нажимает заголовок "Release Date", ждёт отправленный именно этим нажатием запрос первой
   * порции списка (ожидание регистрируется до нажатия, а в покое список запросов не шлёт),
   * строки из ответа и направление из запроса в адресе, затем подгружает весь список.
   */
  async clickReleaseDateHeader(): Promise<void> {
    const firstPortion = this.page.waitForRequest(isReleaseDateFirstPortion, {
      timeout: APPS_DEFAULT_SORT.loginTimeoutMs,
    });
    firstPortion.catch(() => undefined);
    await this.click(this.releaseDateHeader.locator('.cell.cursor-pointer'));
    await test.step(`Дождаться списка версий после нажатия заголовка [api=${APPS_DEFAULT_SORT.api.list}, sortBy=${data.sortBy}]`, async () => {
      const response = await (await firstPortion).response();
      if (!response) throw new Error('Запрос списка версий завершился без ответа');
      if (!response.ok()) throw new Error(`Список версий не загрузился: ${response.status()}`);
      const requestedDir = new URL(response.url()).searchParams.get('sortDir') ?? '';
      const body = LIST_PORTION_SCHEMA.parse(await response.json());
      this.total = body.countTotal;
      const versions = body.records.map(
        ({ versionNumber }) => `${versionNumber.versionName}.${versionNumber.versionCode}`,
      );
      await this.page.waitForFunction(
        ({ cell, expected }) =>
          [...document.querySelectorAll('app-table-body app-table-body-row')]
            .map((row) => row.querySelector(cell)?.textContent?.trim())
            .join(',') === expected.join(','),
        { cell: data.versionCellSelector, expected: versions },
        { timeout: APPS_DEFAULT_SORT.loginTimeoutMs },
      );
      await this.page.waitForURL(
        (url) =>
          url.searchParams.get('sortBy') === data.sortBy &&
          url.searchParams.get('sortDir') === requestedDir,
        { timeout: APPS_DEFAULT_SORT.loginTimeoutMs },
      );
    });
    await this.loadAllRows();
  }

  /**
   * Читает направление с индикатора, сортировку из адреса и все строки списка (версия и дата).
   * @returns Состояние списка.
   */
  async readListState(): Promise<ListState> {
    const direction = await this.readDirection();
    const { sortBy, sortDir } = this.readSortFromUrl();
    const versions = await this.performAction(
      `Прочитать версии списка [ячейка=${data.versionCellSelector}]`,
      async () =>
        (await this.versionRows.locator(data.versionCellSelector).allTextContents()).map((text) =>
          text.trim(),
        ),
    );
    const dates = await this.readReleaseDates();
    if (versions.length !== dates.length) {
      throw new Error(`Версий в списке ${versions.length}, дат релиза ${dates.length}`);
    }
    const rows = versions.map((version, index) => `${version} ${dates[index]?.text ?? ''}`);
    return { direction, sortBy, sortDir, dates, rows };
  }

  /**
   * Сценарий AA-901313-001: два нажатия заголовка "Release Date" на вкладке "APPS".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkReleaseDateSort({
    appsReleaseDateSortPage: page,
    expectedResult,
  }: AppsReleaseDateSortFixtures): Promise<void> {
    // Шаг 1: нажать заголовок "Release Date"; направление не задаётся заранее, а читается с индикатора.
    await page.clickReleaseDateHeader();
    const first = await page.readListState();
    const firstTimes = first.dates.map(({ time }) => time);
    const firstTop = firstTimes[0];
    const extremeTop =
      first.direction === 'asc' ? Math.min(...firstTimes) : Math.max(...firstTimes);
    // 1.1: индикатор задаёт направление (совпадает с адресом), весь список упорядочен по дате
    // в этом направлении, сверху крайняя дата (самая старая при asc, самая новая при desc).
    await page.checkDeepEqual(
      {
        directionShown: first.direction !== '',
        direction: first.direction,
        sortBy: first.sortBy,
        rowCount: first.rows.length,
        topIsExtreme: firstTop === extremeTop,
        dates: first.dates.map(({ text }) => text),
      },
      {
        directionShown: true,
        direction: first.sortDir,
        sortBy: data.sortBy,
        rowCount: page.total,
        topIsExtreme: true,
        dates: sortDates(first.dates, first.direction === 'asc' ? 'asc' : 'desc'),
      },
      '1.1 Порядок версий APPS после первого нажатия "Release Date"',
      data.expected.sortedByIndicator,
    );
    // Шаг 2: повторно нажать заголовок "Release Date".
    await page.clickReleaseDateHeader();
    const second = await page.readListState();
    const opposite = getOppositeDirection(first.direction);
    // 2.1: направление противоположно шагу 1 (индикатор и адрес), строки — точный обратный порядок шага 1.
    await page.checkDeepEqual(
      {
        direction: second.direction,
        sortDir: second.sortDir,
        sortBy: second.sortBy,
        rows: second.rows,
      },
      {
        direction: opposite,
        sortDir: opposite,
        sortBy: data.sortBy,
        rows: [...first.rows].reverse(),
      },
      '2.1 Порядок версий APPS после повторного нажатия "Release Date"',
      expectedResult,
    );
  }
}

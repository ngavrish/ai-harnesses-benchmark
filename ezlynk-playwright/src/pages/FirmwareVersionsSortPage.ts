import { test, type Locator, type Request, type Response } from '@playwright/test';
import { z } from 'zod';
import {
  FIRMWARE_VERSIONS_SORT as data,
  type FirmwareSortColumn,
} from '../testdata/firmwareVersionsSort.js';
import { FirmwareAgentTabsPage } from './FirmwareAgentTabsPage.w6.js';

type FirmwareVersionsSortFixtures = Parameters<
  Parameters<typeof import('../testdata/firmwareVersionsSortFixtures.js').test>[2]
>[0];

/** Первая порция списка прошивок: общее число записей и версии в порядке ответа. */
const LIST_PORTION_SCHEMA = z.object({
  countFiltered: z.number().int(),
  records: z.array(z.object({ versionNumber: z.number() })),
});

/** Строка списка прошивок, как она видна на экране. */
type FirmwareRow = { version: string; date: string; type: string; locked: boolean };

/** Направление сортировки с индикатора заголовка; пустая строка — индикатора нет. */
type SortDirection = 'asc' | 'desc' | '';

/** Состояние списка после нажатия заголовка. */
export type SortView = {
  activeColumns: string[];
  directionShown: boolean;
  /** Направление: в фактическом состоянии — с индикатора, в ожидаемом — из адреса страницы. */
  direction: SortDirection;
  urlSortBy: string;
  rowCount: number;
  hasDistinctValues: boolean;
  keys: number[];
};

/**
 * Переводит дату списка "M/D/YY, h:mm AM" в число минут для сравнения.
 * @param text Текст ячейки "Date Created".
 * @returns Минуты от начала эпохи (UTC-независимое сравнение в пределах одного формата).
 */
function parseCreatedDate(text: string): number {
  const match =
    /^(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{2}),\s*(?<hour>\d{1,2}):(?<minute>\d{2})\s*(?<period>AM|PM)$/u.exec(
      text.trim(),
    );
  const groups = match?.groups;
  if (!groups) throw new Error(`Дата "${text}" не в формате M/D/YY, h:mm AM`);
  const hour12 = Number(groups.hour) % 12;
  const hour = groups.period === 'PM' ? hour12 + 12 : hour12;
  return (
    Date.UTC(
      2000 + Number(groups.year),
      Number(groups.month) - 1,
      Number(groups.day),
      hour,
      Number(groups.minute),
    ) / 60_000
  );
}

/**
 * Вычисляет ключ сортировки строки по столбцу.
 * @param row Строка списка.
 * @param column Столбец сортировки.
 * @returns Числовой ключ: версия, минуты даты, позиция типа, 1 — заблокирована.
 */
function buildSortKey(row: FirmwareRow, column: FirmwareSortColumn): number {
  switch (column.sortBy) {
    case data.columns.version.sortBy:
      return Number(row.version);
    case data.columns.dateCreated.sortBy:
      return parseCreatedDate(row.date);
    case data.columns.firmwareType.sortBy: {
      const index = data.typeOrder.indexOf(row.type);
      if (index < 0) throw new Error(`Неизвестный тип прошивки "${row.type}"`);
      return index;
    }
    case data.columns.status.sortBy:
      return row.locked ? 1 : 0;
    default:
      throw new Error(`Нет ключа сортировки для столбца ${column.name}`);
  }
}

/**
 * Сортирует ключи в заданном направлении (копия массива).
 * @param keys Ключи строк.
 * @param direction Направление сортировки.
 * @returns Отсортированная копия.
 */
function sortKeys(keys: number[], direction: SortDirection): number[] {
  return [...keys].sort((a, b) => (direction === 'desc' ? b - a : a - b));
}

/**
 * Проверяет, что запрос — первая порция списка прошивок с сортировкой по столбцу.
 * @param request Запрос браузера.
 * @param sortBy Ключ сортировки столбца.
 * @returns true для GET списка с нужным sortBy и skip=0.
 */
function isFirstPortion(request: Request, sortBy: string): boolean {
  const url = new URL(request.url());
  return (
    request.method() === 'GET' &&
    url.pathname.startsWith(data.api.list) &&
    url.searchParams.get('sortBy') === sortBy &&
    (url.searchParams.get('skip') ?? '0') === '0'
  );
}

/**
 * Проверяет, что ответ — следующая порция списка прошивок.
 * @param response Ответ сервера.
 * @param skip Сколько строк уже загружено.
 * @returns true для GET списка с заданным skip.
 */
function isNextPortion(response: Response, skip: number): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname.startsWith(data.api.list) &&
    url.searchParams.get('skip') === String(skip)
  );
}

/** Раздел "Firmware Versions" администратора AA: сортировка списка прошивок по столбцам. */
export class FirmwareVersionsSortPage extends FirmwareAgentTabsPage {
  /** Сортировка до шагов кейса (Preconditions); её возвращает Cleanup. */
  private initialSort = { sortBy: '', sortDir: '' };

  /** Число прошивок вкладки по последнему ответу первой порции. */
  private total = 0;

  /**
   * Находит строки списка прошивок.
   * @returns Локатор строк.
   */
  get firmwareRows(): Locator {
    return this.page.locator('app-table-body-row.firmware-row');
  }

  /**
   * Находит ячейки заголовка списка.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-row app-table-header-cell');
  }

  /**
   * Находит ячейку заголовка столбца по подписи.
   * @param column Столбец.
   * @returns Локатор ячейки заголовка.
   */
  getHeaderCell(column: FirmwareSortColumn): Locator {
    return this.headerCells.filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${column.name}\\s*$`) }),
    });
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): { sortBy: string; sortDir: string } {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /** Preconditions: вход администратором, список прошивок открыт, исходная сортировка зафиксирована. */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.waitFor(this.firmwareRows.first());
    this.initialSort = this.readSortFromUrl();
    await test.step(`Прочитать исходную сортировку [sortBy=${this.initialSort.sortBy}, sortDir=${this.initialSort.sortDir}]`, () => {
      if (!this.initialSort.sortBy || !this.initialSort.sortDir)
        throw new Error(`В адресе списка прошивок нет сортировки: ${this.page.url()}`);
    });
  }

  /**
   * Нажимает заголовок столбца и ждёт первую порцию списка, отправленную этим нажатием,
   * её строки на экране и сортировку в адресе.
   * @param column Столбец.
   */
  async clickHeader(column: FirmwareSortColumn): Promise<void> {
    const firstPortion = this.page.waitForRequest((r) => isFirstPortion(r, column.sortBy), {
      timeout: data.loginTimeoutMs,
    });
    firstPortion.catch(() => undefined);
    await this.click(this.getHeaderCell(column).locator('.cell.cursor-pointer'));
    await test.step(`Дождаться списка прошивок после нажатия заголовка [столбец=${column.name}, sortBy=${column.sortBy}]`, async () => {
      const response = await (await firstPortion).response();
      if (!response) throw new Error('Запрос списка прошивок завершился без ответа');
      if (!response.ok()) throw new Error(`Список прошивок не загрузился: ${response.status()}`);
      const requestedDir = new URL(response.url()).searchParams.get('sortDir') ?? '';
      const body = LIST_PORTION_SCHEMA.parse(await response.json());
      this.total = body.countFiltered;
      const versions = body.records.map(({ versionNumber }) => String(versionNumber));
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body-row.firmware-row .firmware-number-name')]
            .map((cell) => cell.textContent?.trim())
            .join(',') === expected.join(','),
        versions,
        { timeout: data.loginTimeoutMs },
      );
      await this.page.waitForURL(
        (url) =>
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('sortDir') === requestedDir,
        { timeout: data.loginTimeoutMs },
      );
    });
  }

  /** Подгружает прокруткой все порции списка прошивок. */
  async loadAllRows(): Promise<void> {
    const total = this.total;
    for (
      let loaded = await this.firmwareRows.count();
      loaded < total;
      loaded = await this.firmwareRows.count()
    ) {
      const nextPage = this.page.waitForResponse((response) => isNextPortion(response, loaded), {
        timeout: data.loginTimeoutMs,
      });
      nextPage.catch(() => undefined);
      await test.step(`Прокрутить список прошивок [загружено=${loaded}, всего=${total}]`, async () => {
        await this.firmwareRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        const response = await nextPage;
        if (!response.ok()) throw new Error(`Порция списка не загрузилась: ${response.status()}`);
        await this.firmwareRows.nth(loaded).waitFor();
      });
    }
  }

  /**
   * Читает направление с индикатора заголовка столбца.
   * @param column Столбец.
   * @returns asc — стрелка вверх, desc — вниз, пустая строка — индикатора нет.
   */
  async readDirection(column: FirmwareSortColumn): Promise<SortDirection> {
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
   * Читает все строки списка: версия, дата, тип и признак блокировки.
   * @returns Строки в порядке списка.
   */
  readRows(): Promise<FirmwareRow[]> {
    return test.step(`Прочитать строки списка прошивок [всего=${this.total}]`, () =>
      this.firmwareRows.evaluateAll(
        (rows, unlockText) =>
          rows.map((row) => {
            const cells = [...row.querySelectorAll('app-table-body-cell')].map((cell) =>
              (cell as HTMLElement).innerText.trim(),
            );
            return {
              version: row.querySelector('.firmware-number-name')?.textContent?.trim() ?? '',
              date: cells[1] ?? '',
              type: cells[2] ?? '',
              locked:
                row.classList.contains('disabled') &&
                [...row.querySelectorAll('app-button')].some(
                  (button) => button.textContent?.trim() === unlockText,
                ),
            };
          }),
        data.unlockText,
      ));
  }

  /**
   * Нажимает заголовок, подгружает весь список и читает его состояние.
   * @param column Столбец шага кейса.
   * @returns Фактическое состояние и ожидаемое (ключи, упорядоченные по индикатору).
   */
  async sortByColumn(column: FirmwareSortColumn): Promise<{ view: SortView; expected: SortView }> {
    await this.clickHeader(column);
    await this.loadAllRows();
    const rows = await this.readRows();
    const direction = await this.readDirection(column);
    const activeColumns = await this.readActiveColumns();
    const url = this.readSortFromUrl();
    const keys = rows.map((row) => buildSortKey(row, column));
    return {
      view: {
        activeColumns,
        directionShown: direction !== '',
        direction,
        urlSortBy: url.sortBy,
        rowCount: rows.length,
        hasDistinctValues: new Set(keys).size > 1,
        keys,
      },
      expected: {
        activeColumns: [column.name],
        directionShown: true,
        direction: url.sortDir === 'asc' || url.sortDir === 'desc' ? url.sortDir : '',
        urlSortBy: column.sortBy,
        rowCount: this.total,
        hasDistinctValues: true,
        keys: sortKeys(keys, direction),
      },
    };
  }

  /** Cleanup: нажимает исходный столбец, пока адрес не покажет исходную сортировку. */
  async restoreSort(): Promise<void> {
    const { sortBy, sortDir } = this.initialSort;
    if (!sortBy) return;
    const column = Object.values(data.columns).find((c) => c.sortBy === sortBy);
    if (!column) throw new Error(`Исходная сортировка ${sortBy} не относится к столбцам кейса`);
    for (let clicks = 0; clicks < data.maxRestoreClicks; clicks++) {
      const current = this.readSortFromUrl();
      if (current.sortBy === sortBy && current.sortDir === sortDir) return;
      await this.clickHeader(column);
    }
    const current = this.readSortFromUrl();
    if (current.sortBy !== sortBy || current.sortDir !== sortDir)
      throw new Error(
        `Cleanup: сортировка ${current.sortBy} ${current.sortDir}, ждали ${sortBy} ${sortDir}`,
      );
  }

  /**
   * Сценарий AA-901159-001: нажатия заголовков "Version", "Date Created", "Firmware Type"
   * и "Status" упорядочивают весь список прошивок по столбцу в направлении индикатора.
   * @param fixtures Подготовленный раздел "Firmware Versions" и текст ожидаемого результата.
   */
  static async checkColumnSort({
    firmwareVersionsSortPage: page,
    expectedResult,
  }: FirmwareVersionsSortFixtures): Promise<void> {
    // Шаг 1: нажать заголовок "Version".
    const version = await page.sortByColumn(data.columns.version);
    // 1.1: прошивки упорядочены по "Version" в выбранном направлении.
    await page.checkDeepEqual(version.view, version.expected, data.expected.version);
    // Шаг 2: нажать заголовок "Date Created".
    const date = await page.sortByColumn(data.columns.dateCreated);
    // 2.1: прошивки упорядочены по "Date Created" в выбранном направлении.
    await page.checkDeepEqual(date.view, date.expected, data.expected.dateCreated);
    // Шаг 3: нажать заголовок "Firmware Type".
    const type = await page.sortByColumn(data.columns.firmwareType);
    // 3.1: прошивки упорядочены по "Firmware Type" в выбранном направлении.
    await page.checkDeepEqual(type.view, type.expected, data.expected.firmwareType);
    // Шаг 4: нажать заголовок "Status".
    const status = await page.sortByColumn(data.columns.status);
    // 4.1: прошивки упорядочены по "Status" в выбранном направлении.
    await page.checkDeepEqual(status.view, status.expected, data.expected.status, expectedResult);
  }
}

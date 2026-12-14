import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w5.js';
import { ECU_PROFILE_CAL_ID_SORT as data } from '../testdata/ecuProfileCalIdSort.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.w5.js';

type CalIdSortFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdSortFixtures.js').test>[2]
>[0];

/** Направление сортировки таблицы Cal ID. */
type SortDir = 'asc' | 'desc';

/** Запись порции списка Cal ID из ответа API портала. */
type CalIdRecord = { value?: { calId?: unknown } };

/** Строка таблицы: Cal ID папки и значение столбца "ECU Profiles". */
type FolderRow = { calId: string; count: number };

/** Раздел "ECU Profiles": сортировка таблицы папок Cal ID вкладки PUBLIC по столбцу "Cal ID". */
export class EcuProfileCalIdSortPage extends EcuProfileTabCountersPage {
  /**
   * Находит кликабельную ячейку заголовка столбца "Cal ID".
   * @returns Локатор ячейки заголовка, переключающей сортировку.
   */
  get calIdHeader(): Locator {
    return this.page
      .locator('app-table-header-cell')
      .filter({ hasText: data.calIdHeaderText })
      .locator('.cell.cursor-pointer');
  }

  /**
   * Нажимает заголовок "Cal ID", дожидается первой порции списка в новом порядке и подгружает
   * все папки вкладки PUBLIC.
   * @param dir Направление сортировки, которое должен включить клик.
   * @returns Число папок Cal ID вкладки (countTotal из ответа списка).
   */
  async clickCalIdHeader(dir: SortDir): Promise<number> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        const skip = url.searchParams.get('skip');
        return (
          request.method() === 'GET' &&
          url.pathname.toLowerCase() === tabData.api.public.toLowerCase() &&
          url.searchParams.get('sortBy')?.toLowerCase() === data.sortBy &&
          (skip === null || skip === '0')
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    listRequest.catch(() => undefined);
    await this.click(this.calIdHeader);
    const total =
      await test.step(`Дождаться списка Cal ID после сортировки [направление=${dir}]`, async () => {
        const request = await listRequest;
        const sortDir = new URL(request.url()).searchParams.get('sortDir')?.toLowerCase();
        if (sortDir !== dir)
          throw new Error(`Клик по заголовку "Cal ID" запросил сортировку ${sortDir}, а не ${dir}`);
        const response = await request.response();
        if (!response?.ok())
          throw new Error(`Список Cal ID не загрузился после сортировки: ${response?.status()}`);
        const body = (await response.json()) as { countTotal?: unknown; records?: CalIdRecord[] };
        if (!Array.isArray(body.records) || typeof body.countTotal !== 'number')
          throw new Error('Список Cal ID после сортировки: неожиданный ответ API');
        const served = body.records.map((record) => String(record.value?.calId ?? ''));
        if (!served.length && body.countTotal > 0)
          throw new Error('Список Cal ID после сортировки: пустая первая порция');
        await expect(async () => {
          const shown = (await this.calIdRows.locator('.calid-name').allTextContents()).map(
            (text) => text.trim(),
          );
          expect(shown.slice(0, served.length)).toEqual(served);
        }).toPass({ timeout: data.loadTimeoutMs });
        await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
        return body.countTotal;
      });
    await this.scrollToLoadAllRows(total);
    return total;
  }

  /**
   * Читает Cal ID и значение столбца "ECU Profiles" всех загруженных строк одним запросом к DOM.
   * @returns Строки таблицы в порядке отображения.
   */
  async readFolderRows(): Promise<FolderRow[]> {
    return test.step(`Прочитать папки Cal ID и число профилей [локатор=${this.calIdRows}]`, async () => {
      const rows = await this.calIdRows.evaluateAll((elements) =>
        elements.map((row) => ({
          calId: row.querySelector('.calid-name')?.textContent?.trim() ?? '',
          countText:
            row.querySelector('.profiles-count')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        })),
      );
      return rows.map((row) => {
        if (!row.calId) throw new Error('Строка таблицы без Cal ID');
        const match = tabData.profilesCount.exec(row.countText);
        if (!match)
          throw new Error(
            `Значение ECU Profiles папки ${row.calId} не распознано: "${row.countText}"`,
          );
        return { calId: row.calId, count: Number(match[1]) };
      });
    });
  }

  /**
   * Сортирует Cal ID эталонным сравнением без учёта регистра.
   * @param calIds Cal ID в исходном порядке.
   * @param dir Направление сортировки.
   * @returns Новый массив Cal ID в эталонном порядке.
   */
  static sortCalIds(calIds: string[], dir: SortDir): string[] {
    const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });
    return [...calIds].sort((left, right) =>
      dir === 'asc' ? collator.compare(left, right) : collator.compare(right, left),
    );
  }

  /**
   * Находит индекс последней папки с ECU-профилями.
   * @param rows Строки таблицы.
   * @returns Индекс строки или -1, если папок с профилями нет.
   */
  static findLastNonEmptyIndex(rows: FolderRow[]): number {
    return rows.reduce((last, row, index) => (row.count > 0 ? index : last), -1);
  }

  /**
   * Проверяет, что все папки с ECU-профилями стоят выше всех папок с "0 profiles", а таблица
   * показывает каждую папку вкладки ровно один раз.
   * @param rows Строки таблицы.
   * @param total Число папок вкладки (countTotal из ответа списка).
   * @param dir Текущее направление сортировки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkGroupsOrder(
    rows: FolderRow[],
    total: number,
    dir: SortDir,
    expectedResult: string,
  ): Promise<void> {
    await this.checkEqual(
      rows.length,
      total,
      `число строк Cal ID при сортировке ${dir}`,
      expectedResult,
    );
    await this.checkEqual(
      new Set(rows.map((row) => row.calId)).size,
      total,
      `число уникальных Cal ID при сортировке ${dir}`,
      expectedResult,
    );
    const lastNonEmpty = EcuProfileCalIdSortPage.findLastNonEmptyIndex(rows);
    await this.checkMinimum(
      lastNonEmpty,
      0,
      `индекс последней папки с профилями при сортировке ${dir}`,
      expectedResult,
    );
    await this.checkBelow(
      lastNonEmpty,
      rows.findIndex((row) => row.count === 0),
      `индекс последней папки с профилями относительно первой пустой папки при сортировке ${dir}`,
      expectedResult,
    );
  }

  /**
   * Проверяет, что папки каждой группы (с профилями и без) идут в эталонном порядке Cal ID.
   * @param rows Строки таблицы.
   * @param dir Ожидаемое направление сортировки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkGroupsSorted(rows: FolderRow[], dir: SortDir, expectedResult: string): Promise<void> {
    const nonEmpty = rows.filter((row) => row.count > 0).map((row) => row.calId);
    const empty = rows.filter((row) => row.count === 0).map((row) => row.calId);
    await this.checkDeepEqual(
      nonEmpty,
      EcuProfileCalIdSortPage.sortCalIds(nonEmpty, dir),
      `Cal ID папок с профилями при сортировке ${dir}`,
      expectedResult,
    );
    await this.checkDeepEqual(
      empty,
      EcuProfileCalIdSortPage.sortCalIds(empty, dir),
      `Cal ID папок без профилей при сортировке ${dir}`,
      expectedResult,
    );
  }

  /**
   * Находит строки таблицы с папкой "IMPORTED" среди всех строк, а не только строк Cal ID.
   * @returns Локатор строк таблицы с текстом "IMPORTED".
   */
  get importedRows(): Locator {
    return this.page.locator('app-table-body-row').filter({ hasText: data.importedName });
  }

  /**
   * Проверяет, что ни в прочитанных папках, ни среди всех строк таблицы нет папки "IMPORTED".
   * @param rows Строки таблицы.
   * @param dir Текущее направление сортировки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkImportedAbsent(
    rows: FolderRow[],
    dir: SortDir,
    expectedResult: string,
  ): Promise<void> {
    await this.checkEqual(
      rows.filter((row) => data.importedName.test(row.calId)).length,
      0,
      `число папок Cal ID с именем IMPORTED при сортировке ${dir}`,
      expectedResult,
    );
    await this.checkElementCount(this.importedRows, 0, expectedResult);
  }

  /**
   * Проверяет данные кейса: в каждой группе порядок по возрастанию и убыванию различим, а пустые
   * папки по Cal ID стоят и до, и после папок с профилями (иначе сортировка без групп неотличима).
   * @param rows Все строки вкладки.
   */
  static assertDistinguishableData(rows: FolderRow[]): void {
    const nonEmpty = EcuProfileCalIdSortPage.sortCalIds(
      rows.filter((row) => row.count > 0).map((row) => row.calId),
      'asc',
    );
    const empty = rows.filter((row) => row.count === 0).map((row) => row.calId);
    const first = nonEmpty.at(0);
    const last = nonEmpty.at(-1);
    const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });
    if (
      nonEmpty.length < 2 ||
      empty.length < 2 ||
      first === undefined ||
      last === undefined ||
      !empty.some((calId) => collator.compare(calId, first) < 0) ||
      !empty.some((calId) => collator.compare(calId, last) > 0)
    )
      throw new Error(
        `Данные кейса: на вкладке PUBLIC папок с профилями ${nonEmpty.length}, пустых ${empty.length} — порядок групп по возрастанию и убыванию неразличим`,
      );
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)" раздела "ECU Profiles",
   * отсортированная по "Cal ID" по убыванию (клик шага 1 включает возрастание), все папки загружены;
   * проверяет данные кейса: есть папки с ECU-профилями и без них.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    const total = await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    // По умолчанию стенд сортирует по возрастанию, клик по заголовку переключает направление.
    const params = new URL(this.page.url()).searchParams;
    if (
      params.get('sortBy')?.toLowerCase() !== data.sortBy ||
      params.get('sortDir')?.toLowerCase() !== 'desc'
    )
      await this.clickCalIdHeader('desc');
    else await this.scrollToLoadAllRows(total);
    EcuProfileCalIdSortPage.assertDistinguishableData(await this.readFolderRows());
  }

  /**
   * Сценарий AA-900257-001: клик по заголовку "Cal ID" сортирует папки по возрастанию, повторный
   * клик — по убыванию; папки с профилями всегда выше пустых, обе группы упорядочены, "IMPORTED" нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdSort({
    calIdSortPage: page,
    expectedResult,
  }: CalIdSortFixtures): Promise<void> {
    // Шаг 1: заголовок "Cal ID" — сортировка по возрастанию.
    const ascTotal = await page.clickCalIdHeader('asc');
    const ascRows = await page.readFolderRows();
    await page.checkGroupsOrder(ascRows, ascTotal, 'asc', data.expected.ascGroups);
    await page.checkGroupsSorted(ascRows, 'asc', data.expected.ascOrder);
    await page.checkImportedAbsent(ascRows, 'asc', data.expected.ascImported);

    // Шаг 2: заголовок "Cal ID" — сортировка по убыванию.
    const descTotal = await page.clickCalIdHeader('desc');
    const descRows = await page.readFolderRows();
    await page.checkGroupsOrder(descRows, descTotal, 'desc', data.expected.descGroups);
    await page.checkGroupsSorted(descRows, 'desc', data.expected.descOrder);
    await page.checkImportedAbsent(descRows, 'desc', expectedResult);
  }
}

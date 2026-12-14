import { expect, test } from '@playwright/test';
import { z } from 'zod';
import { ADMIN_CCPA_DEFAULT_SORT as data } from '../testdata/adminCcpaDefaultSort.js';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.w5-1.js';
import { AdminCcpaColumnSortPage, parseRequestDate } from './AdminCcpaColumnSortPage.w5.js';

type AdminCcpaDefaultSortFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCcpaDefaultSortFixtures.js').test>[2]
>[0];

/** Ответ GET /api/admin/ccpa: общее число заявок и даты записей (ISO). */
const CCPA_LIST_SCHEMA = z.object({
  countTotal: z.number().int(),
  records: z.array(z.object({ version: z.string() })),
});

/** Таблица заявок "Do Not Sell My Personal Info": исходная сортировка без действий пользователя. */
export class AdminCcpaDefaultSortPage extends AdminCcpaColumnSortPage {
  /** Общее число заявок из первой страницы списка, загруженной при открытии раздела. */
  private totalRequests = 0;

  /**
   * Выполняет Preconditions: вход администратором, страница заявок CCPA без параметров сортировки
   * (исходная сортировка), первая страница отрисована; по всему списку проверяет Test Data —
   * не меньше двух различающихся дат.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    const { baseUrl } = ADMIN_CCPA_MENU.credentials;
    const route = ADMIN_CCPA_MENU.routes.ccpaRequests;
    const firstPage = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.ccpaList &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.listTimeoutMs },
    );
    await test.step(`Открыть страницу заявок CCPA [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, baseUrl).href, {
        timeout: ADMIN_CCPA_MENU.loginTimeoutMs,
      });
    });
    this.totalRequests =
      await test.step(`Дождаться списка заявок [путь=${data.api.ccpaList}]`, async () => {
        const response = await firstPage;
        if (!response.ok()) throw new Error(`Список заявок не загрузился: ${response.status()}`);
        return CCPA_LIST_SCHEMA.parse(await response.json()).countTotal;
      });
    await this.waitFor(this.requestRows.first());
    await this.waitFor(this.globalLoading, 'detached');
    const url = new URL(data.api.ccpaList, baseUrl);
    url.search = new URLSearchParams({
      skip: '0',
      take: String(data.preconditionTake),
    }).toString();
    const distinctDates =
      await test.step(`Прочитать список заявок [путь=${data.api.ccpaList}, take=${data.preconditionTake}]`, async () => {
        const response = await this.page.request.get(url.href);
        if (!response.ok()) throw new Error(`Список заявок не загрузился: ${response.status()}`);
        const { records } = CCPA_LIST_SCHEMA.parse(await response.json());
        // Таблица показывает дату с точностью до минуты.
        return new Set(records.map((record) => record.version.slice(0, 16))).size;
      });
    await test.step(`Проверить данные кейса [разных_дат=${distinctDates}, минимум=${data.minDistinctDates}]`, () => {
      if (distinctDates < data.minDistinctDates)
        throw new Error(
          `Preconditions не выполнены: ${distinctDates} разных дат заявок, а кейсу нужно не меньше ${data.minDistinctDates}`,
        );
    });
  }

  /**
   * Шаг 1 и проверка 1.1: не меняя сортировку, подгружает все заявки и одной проверкой сверяет
   * активный индикатор "Date" по убыванию, сортировку в адресе, невозрастание дат сверху вниз
   * (равные соседи допустимы) и то, что первая заявка — самая новая.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkNewestRequestsOnTop(expectedResult: string): Promise<void> {
    const column = data.dateColumn;
    await this.loadAllRows(this.totalRequests);
    const direction = await this.readColumnDirection(column);
    const dates = await this.readColumnCells(column);
    const urlSort = this.readSortFromUrl();
    const times = dates.map(parseRequestDate);
    const unparsedDates = dates.filter((_, index) => Number.isNaN(times[index]));
    // Стабильная сортировка по убыванию сохраняет порядок заявок с одинаковой минутой.
    const newestFirst = dates
      .map((text, index) => ({ text, time: times[index] ?? Number.NaN }))
      .sort((left, right) => (right.time || 0) - (left.time || 0))
      .map((item) => item.text);
    const newestTime = Math.max(...times.filter((time) => !Number.isNaN(time)));
    await this.recordCheck(
      `Проверить порядок заявок [столбец=${column.name}, направление=${direction}, заявок=${dates.length}, всего=${this.totalRequests}]`,
      async () => {
        const actual = {
          dateColumnActive: direction !== 'none',
          direction,
          sortBy: urlSort.sortBy,
          sortDir: urlSort.sortDir,
          allRowsLoaded: dates.length >= this.totalRequests,
          hasDistinctDates: new Set(dates).size > 1,
          newestOnTop: times[0] === newestTime,
          unparsedDates,
          dates,
        };
        const expected = {
          dateColumnActive: true,
          direction: data.expectedSort.sortDir,
          sortBy: data.expectedSort.sortBy,
          sortDir: data.expectedSort.sortDir,
          allRowsLoaded: true,
          hasDistinctDates: true,
          newestOnTop: true,
          unparsedDates: [],
          dates: newestFirst,
        };
        expect(actual, expectedResult).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901263-001: порядок заявок без изменения сортировки (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkRequestsSortedByDate({
    adminCcpaDefaultSortPage: page,
    expectedResult,
  }: AdminCcpaDefaultSortFixtures): Promise<void> {
    // Шаг 1: просмотреть порядок заявок, не меняя сортировку (1.1).
    await page.checkNewestRequestsOnTop(expectedResult);
  }
}

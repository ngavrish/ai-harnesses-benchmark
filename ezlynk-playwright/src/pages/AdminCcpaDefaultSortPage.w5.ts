import { expect } from '@playwright/test';
import { ADMIN_CCPA_DEFAULT_SORT as data } from '../testdata/adminCcpaDefaultSort.w5.js';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.w5-1.js';
import { AdminCcpaColumnSortPage, parseRequestDate } from './AdminCcpaColumnSortPage.w5-1.js';

type AdminCcpaDefaultSortFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCcpaDefaultSortFixtures.w5.js').test>[2]
>[0];

/** Таблица заявок "Do Not Sell My Personal Info": исходная сортировка без действий пользователя. */
export class AdminCcpaDefaultSortPage extends AdminCcpaColumnSortPage {
  /** Общее число заявок из первой страницы списка, которую приложение загрузило при открытии раздела. */
  private totalRequests = 0;

  /**
   * Выполняет Preconditions: вход администратором, страница заявок CCPA без параметров сортировки
   * (исходная сортировка), первая страница отрисована; по датам строк на экране проверяет
   * Test Data — не меньше двух различающихся дат (при нехватке догружает порции прокруткой).
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.totalRequests = await this.openRequestsPage(ADMIN_CCPA_MENU.routes.ccpaRequests);
    await this.ensureDistinctCells([data.dateColumn], data.minDistinctDates, this.totalRequests);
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

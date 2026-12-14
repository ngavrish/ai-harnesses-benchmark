import type { Locator } from '@playwright/test';
import { GLOBAL_SEARCH_ECU_PROFILE_RESULT as data } from '../testdata/globalSearchEcuProfileResult.js';
import { GlobalSearchExpandPage } from './GlobalSearchExpandPage.w5.js';

type GlobalSearchEcuProfileResultFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchEcuProfileResultFixtures.w5.js').test>[2]
>[0];

/** Результаты глобального поиска техника: запись ECU-профиля и переход на страницу профиля. */
export class GlobalSearchEcuProfileResultPage extends GlobalSearchExpandPage {
  /**
   * Находит поле ввода глобального поиска.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.searchGroup.locator('input.search-text-box');
  }

  /**
   * Находит заголовок столбца списка результатов по точному тексту.
   * @param name Текст заголовка ("Result" или "Details").
   * @returns Локатор заголовка столбца.
   */
  getColumnHeader(name: string): Locator {
    return this.page
      .locator('app-global-search-list app-table-header-cell')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
  }

  /**
   * Находит запись результатов, имя в которой точно совпадает с профилем кейса (без чужих копий).
   * @returns Локатор строки результата.
   */
  get profileRow(): Locator {
    return this.page.locator('app-global-search-list app-table-body-row').filter({
      has: this.page
        .locator('a.main-link')
        .filter({ hasText: new RegExp(`^\\s*${data.profileName}\\s*$`) }),
    });
  }

  /**
   * Находит ссылку с точным именем профиля кейса в столбце "Details" найденной записи.
   * @returns Локатор ссылки.
   */
  get profileLink(): Locator {
    return this.profileRow.locator('a.main-link');
  }

  /**
   * Находит значение столбца "Result" в записи профиля.
   * @returns Локатор метки типа результата.
   */
  get profileRowType(): Locator {
    return this.profileRow.locator('app-table-body-cell').first().locator('.main-info');
  }

  /**
   * Находит последний элемент навигационной цепочки страницы.
   * @returns Локатор последнего элемента цепочки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Выполняет Cleanup: раскрывает поиск, очищает поле и закрывает его крестиком.
   */
  async clearSearch(): Promise<void> {
    if (!(await this.getAttribute(this.searchGroup, 'class'))?.includes('focused'))
      await this.click(this.searchIcon);
    await this.fill(this.searchInput, '');
    await this.click(this.closeIcon);
    await this.waitFor(this.focusedSearchGroup, 'detached');
  }

  /**
   * Сценарий AA-901009-001: запись ECU-профиля в результатах поиска и переход по имени на страницу профиля.
   * @param fixtures Подготовленная страница "Customers" и текст ожидаемого результата 2.1.
   */
  static async checkEcuProfileSearchResult({
    globalSearchEcuProfileResultPage: page,
    expectedResult,
  }: GlobalSearchEcuProfileResultFixtures): Promise<void> {
    // Шаг 1: нажать иконку поиска и ввести запрос.
    await page.click(page.searchIcon);
    await page.fill(page.searchInput, data.query);
    // 1.1: столбцы "Result"/"Details"; в записи профиля "ECU Profile" и имя профиля.
    await page.checkVisibility(
      [
        page.getColumnHeader(data.texts.resultColumn),
        page.getColumnHeader(data.texts.detailsColumn),
      ],
      data.expected.searchRow,
    );
    await page.checkText(page.profileRowType, data.texts.resultType, data.expected.searchRow);
    await page.checkText(page.profileLink, data.profileName, data.expected.searchRow);
    // Шаг 2: нажать имя профиля в найденной записи.
    await page.click(page.profileLink);
    // 2.1: открывается страница ECU-профиля "AAT-REAL ECMTCM 1".
    await page.checkUrl(page.page, data.profilePageUrl, {}, data.expected.profilePage);
    await page.checkText(page.breadcrumbLast, data.profileName, expectedResult);
  }
}

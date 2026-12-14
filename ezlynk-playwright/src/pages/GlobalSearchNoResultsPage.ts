import type { Locator } from '@playwright/test';
import { GLOBAL_SEARCH_NO_RESULTS as data } from '../testdata/globalSearchNoResults.js';
import { GlobalSearchEcuProfileResultPage } from './GlobalSearchEcuProfileResultPage.js';

type GlobalSearchNoResultsFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchNoResultsFixtures.js').test>[2]
>[0];

/** Страница результатов глобального поиска техника, когда по запросу ничего не найдено. */
export class GlobalSearchNoResultsPage extends GlobalSearchEcuProfileResultPage {
  /**
   * Находит заголовок страницы результатов поиска.
   * @returns Локатор заголовка.
   */
  get resultsTitle(): Locator {
    return this.page.locator('app-global-search-list .top-bar-container__title');
  }

  /**
   * Находит плейсхолдер пустого списка результатов.
   * @returns Локатор плейсхолдера.
   */
  get emptyPlaceholder(): Locator {
    return this.page.locator('app-global-search-list app-table-empty-placeholder');
  }

  /**
   * Находит заголовок плейсхолдера пустого списка.
   * @returns Локатор заголовка плейсхолдера.
   */
  get placeholderTitle(): Locator {
    return this.emptyPlaceholder.locator('h4');
  }

  /**
   * Находит пояснение плейсхолдера пустого списка.
   * @returns Локатор пояснения.
   */
  get placeholderMessage(): Locator {
    return this.emptyPlaceholder.locator('.message');
  }

  /**
   * Читает заголовок страницы результатов так, как он отображается (регистр задаёт оформление страницы).
   * @returns Отображаемый текст заголовка.
   */
  async readDisplayedTitle(): Promise<string> {
    await this.waitFor(this.resultsTitle);
    return this.performAction(
      `Прочитать отображаемый заголовок страницы [локатор=${this.resultsTitle}]`,
      async () => (await this.resultsTitle.innerText()).trim(),
    );
  }

  /**
   * Сценарий AA-900999-001: запрос без совпадений показывает плейсхолдер "No results to display".
   * @param fixtures Подготовленная страница "Customers" и текст ожидаемого результата 2.1.
   */
  static async checkNoResultsPlaceholder({
    globalSearchNoResultsPage: page,
    expectedResult,
  }: GlobalSearchNoResultsFixtures): Promise<void> {
    // Шаг 1: нажать иконку поиска в верхней панели.
    await page.click(page.searchIcon);
    // Шаг 2: ввести запрос без совпадений.
    await page.fill(page.searchInput, data.query);
    // 2.1: плейсхолдер "No results to display" с пояснением; заголовок страницы "No Results Found".
    await page.checkText(
      page.placeholderTitle,
      data.texts.placeholderTitle,
      data.expected.noResults,
    );
    await page.checkText(
      page.placeholderMessage,
      data.texts.placeholderMessage,
      data.expected.noResults,
    );
    await page.checkEqual(
      await page.readDisplayedTitle(),
      data.texts.pageTitle,
      'Отображаемый заголовок страницы результатов поиска',
      expectedResult,
    );
  }
}

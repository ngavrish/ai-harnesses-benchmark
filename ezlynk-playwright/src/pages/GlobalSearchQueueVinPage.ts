import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as purchase } from '../testdata/autoLynkPurchase.js';
import { GLOBAL_SEARCH_QUEUE_VIN as data } from '../testdata/globalSearchQueueVin.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.w7.js';
import { AutoLynkQueueSearchPage } from './AutoLynkQueueSearchPage.w7.js';

type GlobalSearchQueueVinFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchQueueVinFixtures.js').test>[2]
>[0];

/** Глобальный поиск техника по VIN и переход из найденной записи во вкладку "QUEUE" раздела "Auto Lynk". */
export class GlobalSearchQueueVinPage extends AutoLynkQueueSearchPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN кейса AA-901003-001.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста для отдельного контекста администратора.
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.vin);
  }

  /**
   * Находит значок глобального поиска в верхнем меню.
   * @returns Локатор значка поиска.
   */
  get globalSearchIcon(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search .container-icon img');
  }

  /**
   * Находит раскрытое поле глобального поиска.
   * @returns Локатор раскрытой группы поиска.
   */
  get openedGlobalSearch(): Locator {
    return this.page.locator('.search-group.focused');
  }

  /**
   * Находит поле ввода глобального поиска.
   * @returns Локатор поля ввода.
   */
  get globalSearchInput(): Locator {
    return this.page.locator('input.search-text-box');
  }

  /**
   * Находит строку результата глобального поиска "In Auto Lynk Queue" с VIN кейса.
   * @returns Локатор строки результата.
   */
  get queueResultRow(): Locator {
    return this.page
      .locator('app-global-search-list app-table-body-row')
      .filter({ has: this.page.locator('.main-info', { hasText: data.queueResultType }) })
      .filter({ hasText: this.vin });
  }

  /**
   * Находит строки таблицы QUEUE.
   * @returns Локатор строк таблицы.
   */
  get queueRows(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-body-row');
  }

  /**
   * Находит подсвеченный VIN кейса в таблице QUEUE.
   * @returns Локатор подсветки VIN.
   */
  get highlightedVin(): Locator {
    return this.vinRow.locator('mark', { hasText: this.vin });
  }

  /**
   * Проверяет вычисленное CSS-свойство элемента.
   * @param locator Проверяемый элемент.
   * @param property Имя CSS-свойства.
   * @param expected Ожидаемое вычисленное значение.
   * @param expectedResult Текст пункта Expected results для итогового шага.
   * @returns Результат проверки в шаге отчёта.
   */
  checkCss(locator: Locator, property: string, expected: string, expectedResult?: string) {
    return this.verify(
      `Проверить CSS-свойство элемента [локатор=${locator}, свойство=${property}, ожидается=${expected}]`,
      () => expect(locator).toHaveCSS(property, expected),
      expectedResult,
    );
  }

  /**
   * Находит VIN кейса поиском по таблице QUEUE и удаляет его из очереди, если он там есть:
   * без поиска запись может оказаться за первой страницей списка.
   */
  override async removeQueuedVin(): Promise<void> {
    if ((await this.getInputValue(this.searchInput)) !== this.vin) await this.fillSearch(this.vin);
    await super.removeQueuedVin();
  }

  /**
   * Выполняет Preconditions: вход техником A, баланс не меньше 100, запись VIN кейса в QUEUE через
   * "Add lynk" (Receive Only, VIN), затем стартовая страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    // Базовая подготовка QUEUE без проверки строки на первой странице списка: вход, удаление VIN, баланс.
    await AutoLynkPurchasePage.prototype.prepareCase.call(this);
    await this.openConfirmation();
    await this.submitPurchase();
    await this.openQueue();
    await this.fillSearch(this.vin);
    await this.waitFor(this.vinRow);
    await this.goto(this.page, new URL(data.routes.customers, purchase.credentials.baseUrl).href);
    await this.waitFor(this.globalSearchIcon);
  }

  /**
   * Шаг 1: открывает глобальный поиск, вводит VIN и дожидается результатов.
   */
  async fillGlobalSearch(): Promise<void> {
    await this.click(this.globalSearchIcon);
    await this.waitFor(this.openedGlobalSearch);
    const searched = this.waitForResponse(this.page, (response) => {
      const url = new URL(response.url());
      return url.pathname === data.api.globalSearch && url.searchParams.get('query') === this.vin;
    });
    await this.fill(this.globalSearchInput, this.vin);
    await searched;
  }

  /**
   * Сценарий AA-901003-001: VIN из результата глобального поиска открывает "QUEUE" только с найденной
   * записью, VIN в поле поиска таблицы и голубой подсветкой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkQueueOpenedFromSearch({
    globalSearchQueueVinPage: page,
    expectedResult,
  }: GlobalSearchQueueVinFixtures): Promise<void> {
    // Шаг 1: поиск по VIN.
    await page.fillGlobalSearch();
    await page.checkVisibility(page.queueResultRow);
    // Шаг 2: VIN в найденной записи.
    await page.loadQueue(
      () => page.click(page.queueResultRow.locator('a.main-link', { hasText: page.vin })),
      page.vin,
    );
    await page.checkVisibility(page.vinRow, data.expected.onlyFound);
    await page.checkElementCount(page.queueRows, 1, data.expected.onlyFound);
    await page.checkValue(page.searchInput, page.vin, data.expected.searchValue);
    await page.checkClass(page.highlightedVin, data.blueHighlightClass, data.expected.highlighted);
    await page.checkCss(
      page.highlightedVin,
      'background-color',
      data.blueHighlightColor,
      expectedResult,
    );
  }
}

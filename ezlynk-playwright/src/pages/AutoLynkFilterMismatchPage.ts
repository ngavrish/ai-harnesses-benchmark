import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_FILTER_MISMATCH as data } from '../testdata/autoLynkFilterMismatch.js';
import { AutoLynkQueueSearchPage } from './AutoLynkQueueSearchPage.js';

type AutoLynkFilterMismatchFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkFilterMismatchFixtures.js').test>[2]
>[0];

/** Вкладка "QUEUE" раздела "Auto Lynk": быстрый фильтр "Agent SN" вместе с VIN в поиске. */
export class AutoLynkFilterMismatchPage extends AutoLynkQueueSearchPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN-записью PREP-AL-1.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовой странице QUEUE).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.vin);
  }

  /**
   * Находит быстрый фильтр "Agent SN".
   * @returns Локатор кнопки фильтра.
   */
  get agentSnFilter(): Locator {
    return this.locateQuickFilter(data.agentSnFilter);
  }

  /**
   * Находит пояснение плейсхолдера пустого списка QUEUE.
   * @returns Локатор текста пояснения.
   */
  get placeholderMessage(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-empty-placeholder .message');
  }

  /**
   * Находит строки списка QUEUE.
   * @returns Локатор строк таблицы.
   */
  get queueRows(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-body-row');
  }

  /**
   * Нажимает быстрый фильтр "Agent SN" и дожидается загрузки отфильтрованного списка.
   */
  async toggleAgentSnFilter(): Promise<void> {
    await this.loadQueue(() => this.click(this.agentSnFilter));
  }

  /**
   * Очищает поле поиска "All VINs / Agent SNs", если в нём есть текст.
   */
  async clearSearch(): Promise<void> {
    if ((await this.searchInput.count()) === 0) return;
    if ((await this.getInputValue(this.searchInput)) === '') return;
    await this.fillSearch('');
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка QUEUE, быстрые фильтры выключены, поиск пуст.
   * Запись VIN PREP-AL-1 подготовлена заранее и не покупается.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.disableQuickFilters();
    await this.clearSearch();
  }

  /**
   * Выполняет Cleanup: очищает поиск и выключает быстрый фильтр "Agent SN".
   * Запись VIN PREP-AL-1 не удаляется.
   */
  override async cleanUpCase(): Promise<void> {
    if ((await this.searchInput.count()) === 0) return;
    await this.clearSearch();
    await this.disableQuickFilters();
  }

  /**
   * Сценарий AA-900892-001: "Agent SN" + VIN в поиске показывают плейсхолдер вместо таблицы.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFilterMismatchPlaceholder({
    autoLynkFilterMismatchPage: page,
    expectedResult,
  }: AutoLynkFilterMismatchFixtures): Promise<void> {
    // Шаг 1: быстрый фильтр "Agent SN".
    await page.toggleAgentSnFilter();
    await page.checkClass(page.agentSnFilter, /\bactive\b/);
    // Шаг 2: VIN-запись в поиске.
    await page.fillSearch(data.vin);
    await page.checkElementCount(page.queueRows, 0, data.expected.placeholder);
    await page.checkVisibility(
      page.locateQuickFilter(data.vinFilterWithMatch),
      data.expected.placeholder,
    );
    await page.checkText(page.emptyPlaceholder, data.placeholderTitle, data.expected.placeholder);
    await page.checkText(page.placeholderMessage, data.placeholderMessage, expectedResult);
  }
}

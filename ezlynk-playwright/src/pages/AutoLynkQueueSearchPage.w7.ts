import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as purchase } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_QUEUE_SEARCH as data } from '../testdata/autoLynkQueueSearch.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.w7.js';

type AutoLynkQueueSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkQueueSearchFixtures.w7.js').test>[2]
>[0];

/** Поиск "All VINs / Agent SNs" во вкладке "QUEUE" раздела "Auto Lynk" с записью тестового VIN. */
export class AutoLynkQueueSearchPage extends AutoLynkPurchasePage {
  /**
   * Открывает вкладку "QUEUE" и расширяет период списка, чтобы в нём были VIN кейса, купленные
   * раньше последних 7 дней.
   */
  override async openQueue(): Promise<void> {
    await super.openQueue();
    await this.selectQueuePeriod();
  }

  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN кейса.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста для отдельного контекста администратора.
   * @param vin VIN кейса; по умолчанию VIN кейса AA-900935-001.
   */
  constructor(page: Page, browser: Browser, vin: string = data.vin) {
    super(page, browser, vin);
  }

  /**
   * Находит поле поиска "All VINs / Agent SNs" списка QUEUE.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator(
      `app-auto-lynk-queue app-table-filter-search input[placeholder="${data.searchPlaceholder}"]`,
    );
  }

  /**
   * Находит плейсхолдер пустого списка QUEUE.
   * @returns Локатор текста плейсхолдера.
   */
  get emptyPlaceholder(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-empty-placeholder h4');
  }

  /**
   * Находит кнопку быстрого фильтра списка QUEUE по тексту.
   * @param text Текст кнопки фильтра.
   * @returns Локатор кнопки фильтра.
   */
  locateQuickFilter(text: RegExp): Locator {
    return this.page
      .locator('app-auto-lynk-queue app-table-filter-button')
      .filter({ hasText: text });
  }

  /**
   * Вводит запрос в поле поиска и дожидается загрузки отфильтрованного списка.
   * @param query Поисковый запрос.
   */
  async fillSearch(query: string): Promise<void> {
    await this.loadQueue(() => this.fill(this.searchInput, query), query);
  }

  /**
   * Выключает включённые быстрые фильтры "VIN" и "Agent SN".
   */
  async disableQuickFilters(): Promise<void> {
    for (const text of data.quickFilters) {
      const filter = this.locateQuickFilter(text);
      await this.waitFor(filter);
      const classes = (await this.getAttribute(filter, 'class')) ?? '';
      if (!/\bactive\b/.test(classes)) continue;
      await this.loadQueue(() => this.click(filter));
    }
  }

  /**
   * Нажимает "Submit" в окне подтверждения и дожидается покупки и обновления списка.
   */
  async submitPurchase(): Promise<void> {
    const purchased = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === purchase.api.purchase &&
        response.ok(),
    );
    // После покупки страница сама обновляет список: ждём этот запрос, чтобы он не попал в следующую загрузку.
    await this.loadQueue(async () => {
      await this.click(this.locateWizardButton('Submit'));
      await purchased;
    });
  }

  /**
   * Выполняет Preconditions: вход, баланс не меньше 100, запись VIN в QUEUE, быстрые фильтры выключены.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openConfirmation();
    await this.submitPurchase();
    await this.openQueue();
    await this.waitFor(this.vinRow);
    await this.disableQuickFilters();
  }

  /**
   * Выполняет Cleanup: очищает поиск, удаляет VIN из QUEUE и списывает добавленные токены.
   */
  override async cleanUpCase(): Promise<void> {
    if (
      (await this.searchInput.count()) > 0 &&
      (await this.getInputValue(this.searchInput)) !== ''
    ) {
      await this.loadQueue(() => this.fill(this.searchInput, ''));
    }
    await super.cleanUpCase();
  }

  /**
   * Сценарий AA-900935-001: поиск без совпадений показывает плейсхолдер "No items to display".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNoMatchPlaceholder({
    autoLynkQueueSearchPage: page,
    expectedResult,
  }: AutoLynkQueueSearchFixtures): Promise<void> {
    // Шаг 1: запрос, которого нет ни у одной записи.
    await page.fillSearch(data.searchQuery);
    await page.checkElementCount(page.vinRow, 0, data.expected.noItems);
    await page.checkVisibility(page.emptyPlaceholder, data.expected.noItems);
    await page.checkText(page.emptyPlaceholder, data.emptyPlaceholder, expectedResult);
  }
}

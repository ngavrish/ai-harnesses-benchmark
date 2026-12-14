import { test, type Locator } from '@playwright/test';
import { ADMIN_VIEW_BALANCE_HISTORY as data } from '../testdata/adminViewBalanceHistory.js';
import { AdminAddTokensPage } from './AdminAddTokensPage.js';
import { SupportBalanceHistoryPage } from './SupportBalanceHistoryPage.js';

type AdminViewBalanceHistoryFixtures = Parameters<
  Parameters<typeof import('../testdata/adminViewBalanceHistoryFixtures.js').test>[2]
>[0];

/**
 * Администратор AA в результатах глобального поиска техника "Test Only Tech 1" (AA-901147-001).
 * Кнопка "View balance history" и чтение страницы истории — общие с AA-901363-001, вход — администратором.
 */
export class AdminViewBalanceHistoryPage extends SupportBalanceHistoryPage {
  /**
   * Находит крошку "Search results" страницы истории баланса.
   * @returns Локатор крошки.
   */
  get searchResultsCrumb(): Locator {
    return this.balanceHistoryRoot
      .locator('app-breadcrumbs .breadcrumb-item')
      .filter({ hasText: data.texts.searchResults });
  }

  /** Выполняет вход администратором AA (ADMIN_EMAIL) и дожидается верхней панели с поиском. */
  override async logIn(): Promise<void> {
    await AdminAddTokensPage.prototype.logIn.call(this);
  }

  /**
   * Preconditions: вход администратором, глобальный поиск техника кейса и раскрытый раздел
   * "Technician" с кнопками "Add tokens" и "View balance history".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.waitFor(this.addTokensButton);
  }

  /** Cleanup: возвращается крошкой "Search results" на страницу результатов поиска. */
  override async cleanCase(): Promise<void> {
    if (!(await this.searchResultsCrumb.isVisible())) return;
    await this.click(this.searchResultsCrumb);
    await test.step(`Дождаться результатов поиска [путь=${data.routes.search}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.search, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.waitFor(this.technicianHeader);
  }

  /**
   * Сценарий AA-901147-001: "View balance history" открывает страницу "<имя> balance history"
   * выбранного техника.
   * @param fixtures Подготовленный раздел "Technician" и текст ожидаемого результата 1.1.
   */
  static async checkBalanceHistoryOfSelectedTechnician({
    adminViewBalanceHistoryPage: admin,
    expectedResult,
  }: AdminViewBalanceHistoryFixtures): Promise<void> {
    // Шаг 1: нажать "View balance history".
    const view = await admin.openBalanceHistory();
    // 1.1: страница "<имя> balance history" с историей баланса выбранного техника.
    await admin.checkDeepEqual(
      view,
      data.expectedView,
      '1.1 Открывается история баланса выбранного техника: страница "<имя> balance history"',
      expectedResult,
    );
  }
}

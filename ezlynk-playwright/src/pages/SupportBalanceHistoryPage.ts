import { test, type Locator, type Response } from '@playwright/test';
import { SUPPORT_BALANCE_HISTORY as data } from '../testdata/supportBalanceHistory.js';
import { AdminAddTokensPage } from './AdminAddTokensPage.js';

type SupportBalanceHistoryFixtures = Parameters<
  Parameters<typeof import('../testdata/supportBalanceHistoryFixtures.js').test>[2]
>[0];

/** Содержимое открытой страницы истории баланса (data-model.md BalanceHistoryView). */
type BalanceHistoryView = {
  breadcrumbs: string[];
  summaryTechnician: string;
  reportOfSearchedTechnician: boolean;
  historyShown: boolean;
};

/**
 * Сотрудник поддержки в результатах глобального поиска техника "Test Only Tech 1" (AA-901363-001).
 * Поиск и раздел "Technician" — общие с окном "ADD TOKENS" администратора.
 */
export class SupportBalanceHistoryPage extends AdminAddTokensPage {
  /**
   * Находит кнопку "View balance history" раздела "Technician".
   * @returns Локатор кнопки.
   */
  get viewBalanceHistoryButton(): Locator {
    return this.technicianSection.getByText(data.texts.viewBalanceHistory, { exact: true });
  }

  /**
   * Находит корневой элемент страницы истории баланса.
   * @returns Локатор страницы.
   */
  get balanceHistoryRoot(): Locator {
    return this.page.locator('app-company-balance-history');
  }

  /**
   * Находит хлебные крошки страницы истории баланса.
   * @returns Локатор названий крошек.
   */
  get breadcrumbItems(): Locator {
    return this.balanceHistoryRoot.locator('app-breadcrumbs .breadcrumb-item .item-title');
  }

  /**
   * Находит значение "Technician" в панели "REPORT SUMMARY".
   * @returns Локатор значения.
   */
  get summaryTechnicianValue(): Locator {
    const summary = this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.reportSummary }),
    });
    return this.findPairValue(summary, data.texts.technician);
  }

  /**
   * Находит историю транзакций: строки таблицы или плейсхолдер пустого периода.
   * @returns Локатор первой из найденных частей истории.
   */
  get transactionHistory(): Locator {
    return this.balanceHistoryRoot
      .locator('app-table-body-row')
      .or(this.balanceHistoryRoot.locator('app-table-empty-placeholder h4'))
      .first();
  }

  /** Выполняет вход сотрудником поддержки и дожидается верхней панели с поиском. */
  override async logIn(): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${'SUPPORT_EMAIL'}]`, async () => {
      await this.page.goto(data.readEnv('WEB_BASE_URL'), { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv('SUPPORT_EMAIL'), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), data.readEnv('SUPPORT_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться верхней панели сотрудника поддержки [локатор=${this.searchInput}]`, async () => {
      await this.searchInput
        .or(this.searchIcon)
        .first()
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Preconditions: вход сотрудником поддержки, глобальный поиск техника кейса и раскрытый раздел
   * "Technician" с кнопкой "View balance history".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    if (!(await this.searchInput.isVisible())) await this.click(this.searchIcon);
    await this.fill(this.searchInput, this.technicianEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await this.waitFor(this.technicianHeader);
    if (!(await this.viewBalanceHistoryButton.isVisible())) await this.click(this.technicianHeader);
    await this.waitFor(this.viewBalanceHistoryButton);
  }

  /**
   * Шаг 1: нажимает "View balance history", дожидается загрузки транзакций и читает страницу.
   * @returns Крошки, техник сводки, принадлежность отчёта найденному технику и наличие истории.
   */
  async openBalanceHistory(): Promise<BalanceHistoryView> {
    const transactions = this.waitForResponse(this.page, (response: Response) =>
      data.api.transactions.test(new URL(response.url()).pathname),
    );
    await this.click(this.viewBalanceHistoryButton);
    const response = await transactions;
    await this.waitFor(this.transactionHistory);
    await this.waitFor(this.summaryTechnicianValue);
    return test.step(`Прочитать страницу истории баланса [локатор=${this.balanceHistoryRoot}]`, async () => {
      const url = new URL(this.page.url());
      const pageUserId = data.routes.balanceReport.exec(url.pathname)?.[1];
      const requestUserId = data.api.transactions.exec(new URL(response.url()).pathname)?.[1];
      return {
        breadcrumbs: (await this.breadcrumbItems.allInnerTexts()).map((text) => text.trim()),
        summaryTechnician: (await this.summaryTechnicianValue.innerText()).trim(),
        reportOfSearchedTechnician:
          url.searchParams.get(data.emailParam) === this.technicianEmail &&
          pageUserId !== undefined &&
          pageUserId === requestUserId,
        historyShown: response.ok() && (await this.transactionHistory.isVisible()),
      };
    });
  }

  /**
   * Сценарий AA-901363-001: "View balance history" открывает страницу "<имя> balance history"
   * с крошками "Search results › <имя> balance history" и историей транзакций выбранного техника.
   * @param fixtures Подготовленный раздел "Technician" и текст ожидаемого результата 1.1.
   */
  static async checkBalanceHistoryOpened({
    supportBalanceHistoryPage: support,
    expectedResult,
  }: SupportBalanceHistoryFixtures): Promise<void> {
    // Шаг 1: нажать "View balance history".
    const view = await support.openBalanceHistory();
    // 1.1: страница "<имя> balance history", крошки и история транзакций выбранного техника.
    await support.checkDeepEqual(
      view,
      data.expectedView,
      '1.1 Страница истории баланса выбранного техника',
      expectedResult,
    );
  }
}

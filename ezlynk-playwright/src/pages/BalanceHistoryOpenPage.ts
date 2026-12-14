import { test } from '@playwright/test';
import { BALANCE_HISTORY_OPEN as data } from '../testdata/balanceHistoryOpen.js';
import { BalanceHistoryCsvPage } from './BalanceHistoryCsvPage.js';

type BalanceHistoryOpenFixtures = Parameters<
  Parameters<typeof import('../testdata/balanceHistoryOpenFixtures.js').test>[2]
>[0];

/** Открытый экран: путь адреса и видимый заголовок верхней панели. */
type OpenedScreen = { path: string; title: string };

/**
 * Портал техника A на странице "Customers" и переход в "Balance History" через баланс в верхнем меню.
 * Вход, баланс, пункт меню и заголовок экрана — из страницы кейса AA-901049-001.
 */
export class BalanceHistoryOpenPage extends BalanceHistoryCsvPage {
  /**
   * Выполняет Preconditions: вход техником A, "Access now" и загрузка стартовой страницы портала.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Дождаться загрузки портала [баланс=${'Your company balance'}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.balanceToggle.waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Шаг 1: нажимает количество токенов в верхнем меню и ждёт выпадающее меню баланса.
   */
  async openBalanceMenu(): Promise<void> {
    await this.click(this.balanceToggle);
    await this.waitFor(this.balanceHistoryMenuItem);
  }

  /**
   * Шаг 2: выбирает "Balance history" и ждёт загрузки открывшегося экрана.
   * @returns Путь адреса и видимый заголовок открытого экрана.
   */
  async selectBalanceHistory(): Promise<OpenedScreen> {
    await this.click(this.balanceHistoryMenuItem);
    return test.step(`Дождаться открытия экрана [пункт=${data.menuItem}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.balanceReportPath, {
        timeout: data.loadTimeoutMs,
      });
      await this.screenTitle.waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      // innerText учитывает CSS text-transform — это текст, который видит пользователь.
      const title = (await this.screenTitle.first().innerText()).trim();
      return { path: new URL(this.page.url()).pathname, title };
    });
  }

  /**
   * Сценарий AA-901045-001: значок баланса и "Balance history" открывают экран "Balance History".
   * @param fixtures Портал техника A на странице "Customers" и текст ожидаемого результата 2.1.
   */
  static async checkBalanceHistoryOpened({
    balanceHistoryOpenPage: page,
    expectedResult,
  }: BalanceHistoryOpenFixtures): Promise<void> {
    // Шаг 1: нажать количество токенов в верхнем меню.
    await page.openBalanceMenu();
    // Шаг 2: выбрать "Balance history".
    const screen = await page.selectBalanceHistory();
    // 2.1: открывается экран "Balance History".
    await page.checkDeepEqual(
      screen,
      data.screen,
      'Открытый экран истории баланса',
      expectedResult,
    );
  }
}

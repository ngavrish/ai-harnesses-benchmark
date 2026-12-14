import { test, type Locator, type Page } from '@playwright/test';
import { MANAGE_EMAILS_DEFAULT_SUPPORT as data } from '../testdata/manageEmailsDefaultSupport.js';
import { WebPageObject } from './WebPageObject.w6.js';

type ManageEmailsDefaultSupportFixtures = Parameters<
  Parameters<typeof import('../testdata/manageEmailsDefaultSupportFixtures.js').test>[2]
>[0];

/**
 * Страница администратора "Manage Emails" (меню "General Settings"): адрес поддержки "Support email".
 */
export class ManageEmailsDefaultSupportPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строку "Support email" в таблице раздела.
   * @returns Локатор строки.
   */
  get supportEmailRow(): Locator {
    return this.page.locator('li.custom-table-list__row').filter({
      has: this.page.locator('.custom-table-list__cell-title', {
        hasText: data.supportEmailTitle,
      }),
    });
  }

  /**
   * Находит ячейку со значением адреса в строке "Support email" (без заголовка и кнопки "Change").
   * @returns Локатор ячейки значения.
   */
  get supportEmailValue(): Locator {
    return this.supportEmailRow.locator(
      '.custom-table-list__cell:not(.custom-table-list__cell-title):not(.custom-table-list__cell-actions)',
    );
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${data.accountName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(
      this.page.locator('form app-button').filter({ hasText: data.loginButtonText }),
    );
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Manage Emails" по адресу раздела и дожидается данных об адресе поддержки.
   */
  async openManageEmails(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    const manageEmails = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.manageEmails && response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.manageEmails}]`, async () => {
      await this.page.goto(new URL(data.routes.manageEmails, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться адреса поддержки [api=${data.api.manageEmails}]`, () =>
      manageEmails);
    await this.checkVisibility(this.supportEmailRow);
  }

  /**
   * Выполняет Preconditions: администратор вошёл, открыт раздел "Manage Emails".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openManageEmails();
  }

  /**
   * Сценарий AA-901238-001: в строке "Support email" отображается адрес поддержки по умолчанию.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDefaultSupportEmail({
    manageEmailsDefaultSupportPage: page,
    expectedResult,
  }: ManageEmailsDefaultSupportFixtures): Promise<void> {
    // Шаг 1: просмотр значения "Support email" на странице.
    const defaultSender =
      await test.step(`Прочитать адрес по умолчанию [переменная=${data.defaultSenderEnv}]`, async () =>
        data.defaultSender);
    // 1.1: в строке "Support email" отображается {{STAND_DEFAULT_SENDER}}.
    await page.checkText(page.supportEmailValue, defaultSender, expectedResult);
  }
}

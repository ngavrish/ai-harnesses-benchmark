import { test, type Locator, type Page } from '@playwright/test';
import { SERVER_INFO_AATOOL_VERSION as data } from '../testdata/serverInfoAatoolVersion.js';
import { WebPageObject } from './WebPageObject.js';

type ServerInfoAatoolVersionFixtures = Parameters<
  Parameters<typeof import('../testdata/serverInfoAatoolVersionFixtures.js').test>[2]
>[0];

/**
 * Страница администратора "Server Information" (меню "General Settings"): версии сервера, API и AATool.
 */
export class ServerInfoAatoolVersionPage extends WebPageObject {
  /** Номер текущей версии AATool, записанный в Preconditions. */
  confirmedVersion = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит заголовок раздела "Server Information".
   * @returns Локатор заголовка.
   */
  get pageTitle(): Locator {
    return this.page.locator('#serverInformationForm h1');
  }

  /**
   * Находит строку "AATool v<N>" (строка "AATool Web app v…" не подходит под шаблон).
   * @returns Локатор строки версии AATool.
   */
  get aatoolLine(): Locator {
    return this.page
      .locator('#serverInformationForm .server-information-item')
      .filter({ hasText: data.aatoolLinePattern });
  }

  /**
   * Находит номер версии N в строке "AATool v<N>".
   * @returns Локатор номера версии.
   */
  get aatoolVersionNumber(): Locator {
    return this.aatoolLine.locator('span span');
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
   * Открывает "Server Information" по адресу раздела, дожидается данных о версиях и строки "AATool v<N>".
   */
  async openServerInformation(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    const serverInfo = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.serverInfo && response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.serverInformation}]`, async () => {
      await this.page.goto(new URL(data.routes.serverInformation, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться данных о версиях [api=${data.api.serverInfo}]`, () => serverInfo);
    await this.checkText(this.pageTitle, data.pageTitle);
    await this.checkVisibility(this.aatoolLine);
  }

  /**
   * Выполняет Preconditions: записан номер текущей версии AATool, администратор вошёл, открыт раздел
   * "Server Information".
   */
  async prepareCase(): Promise<void> {
    this.confirmedVersion =
      await test.step(`Прочитать записанный номер текущей версии AATool [переменная=${data.confirmedVersionEnv}]`, async () =>
        data.confirmedVersion);
    await this.logIn();
    await this.openServerInformation();
  }

  /**
   * Сценарий AA-901250-001: номер в строке "AATool v<N>" совпадает с записанным номером текущей версии.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAatoolVersion({
    serverInfoAatoolVersionPage: page,
    expectedResult,
  }: ServerInfoAatoolVersionFixtures): Promise<void> {
    // Шаг 1: просмотр строки "AATool v<N>".
    // 1.1: номер N совпадает с записанным в Preconditions номером текущей версии.
    await page.checkText(page.aatoolVersionNumber, page.confirmedVersion, expectedResult);
  }
}

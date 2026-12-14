import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as data } from '../testdata/autoLynkPurchase.js';
import { WebPageObject } from './WebPageObject.w7.js';

/** Окно "ADD TOKENS" администратора AA: изменение баланса токенов техника через глобальный поиск. */
export class AdminTokenBalancePage extends WebPageObject {
  /**
   * Связывает страницу с браузерной страницей администратора.
   * @param page Браузерная страница отдельной сессии администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит поле глобального поиска администратора.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator('#searchFormInput');
  }

  /**
   * Находит раздел "Technician" результатов глобального поиска.
   * @returns Локатор аккордеона Technician.
   */
  get technicianSection(): Locator {
    return this.page.locator('app-accordion.global-search-list__accordion').filter({
      has: this.page.locator('app-accordion-header', { hasText: data.adminTechnicianSection }),
    });
  }

  /**
   * Находит окно "ADD TOKENS".
   * @returns Локатор модального окна пополнения токенов.
   */
  get addTokensModal(): Locator {
    return this.page.locator('app-add-tokens-modal');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться поля глобального поиска [локатор=${this.searchInput}]`, async () => {
      await this.searchInput.waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Находит техника глобальным поиском и меняет его баланс в окне "ADD TOKENS".
   * @param technicianEmail Адрес техника для глобального поиска.
   * @param tokens Число токенов; отрицательное значение списывает токены.
   */
  async addTechnicianTokens(technicianEmail: string, tokens: number): Promise<void> {
    await this.fill(this.searchInput, technicianEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await this.click(this.technicianSection.first().locator('app-accordion-header'));
    await this.click(
      this.technicianSection.first().locator('app-button-icon').filter({ hasText: 'Add tokens' }),
    );
    await this.fill(this.addTokensModal.locator('input[name="tokensToAdd"]'), String(tokens));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        data.api.tokenBalance.test(new URL(response.url()).pathname) &&
        response.ok(),
    );
    await this.click(this.addTokensModal.locator('app-button').filter({ hasText: 'Submit' }));
    await saved;
  }

  /**
   * Открывает отдельную сессию администратора, меняет баланс техника A и закрывает сессию.
   * @param browser Браузер теста для отдельного контекста администратора.
   * @param tokens Число токенов; отрицательное значение списывает токены.
   */
  static async addTokens(browser: Browser, tokens: number): Promise<void> {
    const context = await browser.newContext();
    try {
      const adminPage = new AdminTokenBalancePage(await context.newPage());
      await adminPage.logIn();
      await adminPage.addTechnicianTokens(data.credentials.email, tokens);
    } finally {
      await context.close();
    }
  }
}

import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { TOKEN_PRICE_CHANGE as data } from '../testdata/tokenPriceChange.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';
import { WebPageObject } from './WebPageObject.js';

type TokenPriceChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenPriceChangeFixtures.js').test>[2]
>[0];

/** Строка скидки из API администратора. */
type DiscountRecord = { id: number; tokenAmount: number; percentOff: string | number };

/**
 * Экранирует текст для точного совпадения в регулярном выражении.
 * @param text Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Строит выражение для цены, за которой не идёт другая цифра ("$2.50", но не "$2.500").
 * @param price Отображаемая цена, например "$2.50".
 * @returns Регулярное выражение для поиска цены в тексте.
 */
function formatPricePattern(price: string): RegExp {
  return new RegExp(`${formatRegExpLiteral(price)}(?!\\d)`);
}

/** "TOKENS SETTINGS" администратора и окно "1. ADD TOKENS" техника A во второй сессии. */
export class TokenPriceChangePage extends WebPageObject {
  /** Браузерный контекст второй сессии техника A. */
  private technicianContext?: BrowserContext;

  /** Страница "Customers" техника A во второй сессии. */
  private technician?: SupportedVehiclesPage;

  /** Признак, что этот прогон отправлял "Save" в окне цены и цену нужно вернуть. */
  private priceSubmitted = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строку "Price per token" на вкладке "TOKENS SETTINGS".
   * @returns Локатор строки цены токена.
   */
  get priceRow(): Locator {
    return this.page.getByRole('listitem').filter({ hasText: data.pricePerTokenLabel });
  }

  /**
   * Находит поле "Price per 1 token" окна "SPECIFY TOKENS PRICE".
   * @returns Локатор поля цены.
   */
  get priceInput(): Locator {
    return this.page.locator('app-change-token-price input[name="price"]');
  }

  /**
   * Возвращает браузерную страницу техника A.
   * @returns Страница второй сессии.
   */
  get technicianPage(): Page {
    if (!this.technician) throw new Error('Сессия техника A не открыта');
    return this.technician.page;
  }

  /**
   * Находит видимый шаг мастера "Refill balance" техника.
   * @returns Локатор текущего шага мастера.
   */
  get wizardStep(): Locator {
    return this.technicianPage.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит значение строки расчёта окна "1. ADD TOKENS".
   * @param key Название строки, например "Total cost".
   * @returns Локатор значения строки.
   */
  findPairValue(key: string): Locator {
    return this.wizardStep
      .locator('app-pair')
      .filter({
        has: this.technicianPage.locator('app-pair-key', {
          hasText: new RegExp(`^\\s*${formatRegExpLiteral(key)}\\s*$`),
        }),
      })
      .locator('app-pair-content');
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
    await test.step(`Дождаться поля глобального поиска [локатор=${'#searchFormInput'}]`, async () => {
      await this.page.locator('#searchFormInput').waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Читает цену токена запросом сессии администратора.
   * @returns Цена одного токена числом.
   */
  readUnitPrice(): Promise<number> {
    return test.step(`Прочитать цену токена [api=${data.api.configuration}]`, async () => {
      const { baseUrl } = data.adminCredentials;
      const response = await this.page.request.get(new URL(data.api.configuration, baseUrl).href);
      if (!response.ok()) throw new Error(`Цена токена не прочитана: ${response.status()}`);
      const { unitPrice } = (await response.json()) as { unitPrice?: string | number };
      if (unitPrice === undefined) throw new Error('В ответе нет поля unitPrice');
      return Number(unitPrice);
    });
  }

  /**
   * Читает строки скидок запросом сессии администратора.
   * @returns Строки таблицы "DISCOUNT SYSTEM".
   */
  readDiscounts(): Promise<DiscountRecord[]> {
    return test.step(`Прочитать скидки [api=${data.api.discounts}]`, async () => {
      const { baseUrl } = data.adminCredentials;
      const response = await this.page.request.get(new URL(data.api.discounts, baseUrl).href);
      if (!response.ok()) throw new Error(`Скидки не прочитаны: ${response.status()}`);
      return ((await response.json()) as { records: DiscountRecord[] }).records;
    });
  }

  /**
   * Открывает "Billing" → "Tokens" (вкладка "TOKENS SETTINGS") и ждёт строку "Price per token".
   */
  async openTokensSettings(): Promise<void> {
    // При ширине 1280 боковое меню администратора свёрнуто: клики по пунктам перехватываются.
    const hamburger = this.page.locator('div.hamburger');
    await this.waitFor(hamburger);
    if (!(await hamburger.evaluate((element) => element.classList.contains('open')))) {
      await this.click(hamburger);
      await this.waitFor(this.page.locator('div.hamburger.open'));
    }
    await this.click(this.page.getByText(data.billingMenu, { exact: true }).first());
    await this.click(this.page.locator(`a[href="${data.routes.tokens}"]`));
    await test.step(`Дождаться страницы токенов [путь=${data.routes.tokensSettings}]`, async () => {
      await this.page.waitForURL(new RegExp(data.routes.tokensSettings), {
        timeout: data.loginTimeoutMs,
      });
      await this.priceRow.waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Нажимает "Change" у "Price per token", вводит цену в "SPECIFY TOKENS PRICE" и ждёт сохранения.
   * @param price Цена для поля "Price per 1 token", например "2.50".
   */
  async setPrice(price: string): Promise<void> {
    await this.click(this.priceRow.locator('app-button').filter({ hasText: data.changeButton }));
    await this.waitFor(this.priceInput);
    await this.fill(this.priceInput, price);
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.unitPrice,
    );
    this.priceSubmitted = true;
    await this.click(
      this.page.locator('app-change-token-price app-button').filter({ hasText: /^\s*Save\s*$/ }),
    );
    const response = await saved;
    if (!response.ok()) throw new Error(`Цена токена не сохранена: ${response.status()}`);
    await this.waitFor(this.priceInput, 'hidden');
  }

  /**
   * Выполняет Preconditions: администратор на "TOKENS SETTINGS" с ценой $20.00 и без скидки
   * с порогом 0, техник A во второй сессии на странице "Customers".
   * @param browser Браузер теста для второй сессии.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn();
    // Стенд применяет скидку от порога включительно (50 токенов → скидка порога 50), поэтому
    // к покупке 1 токена применилась бы и скидка с порогом 0, и с порогом 1.
    const forbidden = (await this.readDiscounts()).filter(
      (record) => Number(record.tokenAmount) <= data.tokensToAdd,
    );
    // Чужую строку скидки удалять нельзя: кейс без неё не выполним.
    if (forbidden.length)
      throw new Error(
        `В "DISCOUNT SYSTEM" есть скидка для ${data.tokensToAdd} токена: ${JSON.stringify(forbidden)}`,
      );
    // Другую цену мог оставить параллельный прогон этого кейса: ждём, пока он вернёт $20.00.
    await test.step(`Дождаться исходной цены токена [цена=${data.initialPrice.display}, ожидание_мс=${data.foreignPriceWaitMs}]`, async () => {
      try {
        await expect
          .poll(() => this.readUnitPrice(), {
            timeout: data.foreignPriceWaitMs,
            intervals: [data.pricePollIntervalMs],
          })
          .toBe(data.initialPrice.amount);
      } catch {
        // Цена так и не вернулась: Preconditions задают её вручную через "Change".
      }
    });
    await this.openTokensSettings();
    if ((await this.readUnitPrice()) !== data.initialPrice.amount)
      await this.setPrice(data.initialPrice.input);
    await this.waitFor(
      this.priceRow.filter({ hasText: formatPricePattern(data.initialPrice.display) }),
    );
    this.technicianContext = await browser.newContext();
    this.technician = new SupportedVehiclesPage(await this.technicianContext.newPage());
    await this.technician.prepareCase();
  }

  /**
   * Шаги 4–5: открывает "Refill balance" техника A и подтверждает пароль в окне "CONFIRMATION".
   */
  async openAddTokens(): Promise<void> {
    const page = this.technicianPage;
    await this.click(page.locator('[title^="Your company balance"]').first());
    await this.click(page.getByText(data.refillBalanceItem, { exact: true }));
    const password = page.getByPlaceholder('Enter password');
    await this.waitFor(password);
    await this.fill(password, data.confirmationPassword, { sensitive: true });
    await this.click(page.getByText('Confirm', { exact: true }));
    await this.waitFor(this.wizardStep.locator('input[name="tokensToAdd"]'));
  }

  /**
   * Cleanup: закрывает окно "1. ADD TOKENS" крестиком, не нажимая "Next".
   */
  async closeAddTokens(): Promise<void> {
    if (!this.technician) return;
    const tokensInput = this.wizardStep.locator('input[name="tokensToAdd"]');
    if (!(await tokensInput.isVisible())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.waitFor(tokensInput, 'hidden');
  }

  /**
   * Cleanup: возвращает цену $20.00 через "Change" и проверяет её на странице и в API.
   */
  async restorePrice(): Promise<void> {
    // Цену, которую этот прогон не менял, держит параллельный прогон: её не трогаем.
    if (!this.priceSubmitted) return;
    if ((await this.readUnitPrice()) !== data.initialPrice.amount) {
      if (await this.priceInput.isVisible()) {
        // Окно цены осталось открытым после ошибки: открываем страницу заново.
        const url = new URL(data.routes.tokensSettings, data.adminCredentials.baseUrl).href;
        await test.step(`Открыть страницу токенов [путь=${data.routes.tokensSettings}]`, async () => {
          await this.page.goto(url, { timeout: data.loginTimeoutMs });
          await this.priceRow.waitFor({ timeout: data.loginTimeoutMs });
        });
      } else if (!new URL(this.page.url()).pathname.startsWith(data.routes.tokensSettings)) {
        await this.openTokensSettings();
      }
      await this.setPrice(data.initialPrice.input);
    } else {
      // Цену $20.00 уже вернул другой прогон: страница могла остаться со старым значением.
      const url = new URL(data.routes.tokensSettings, data.adminCredentials.baseUrl).href;
      await test.step(`Открыть страницу токенов заново [путь=${data.routes.tokensSettings}]`, async () => {
        await this.page.goto(url, { timeout: data.loginTimeoutMs });
        await this.priceRow.waitFor({ timeout: data.loginTimeoutMs });
      });
    }
    await this.checkTextContains(this.priceRow, formatPricePattern(data.initialPrice.display));
    await this.checkEqual(
      await this.readUnitPrice(),
      data.initialPrice.amount,
      'Цена токена в API после Cleanup',
    );
  }

  /**
   * Закрывает вторую сессию техника A и забывает её страницу.
   */
  async closeTechnicianSession(): Promise<void> {
    const context = this.technicianContext;
    this.technicianContext = undefined;
    this.technician = undefined;
    await context?.close();
  }

  /**
   * Сценарий AA-901346-001: новая цена $2.50 используется в "Total cost" техника для 1 токена.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewPriceUsed({
    tokenPriceChangePage: page,
    expectedResult,
  }: TokenPriceChangeFixtures): Promise<void> {
    // Шаг 1: в "Price per token" отображается $20.00.
    await page.checkTextContains(page.priceRow, formatPricePattern(data.initialPrice.display));
    // Шаги 2–3: "Change" → 2.50 → "Save".
    await page.setPrice(data.newPrice.input);
    // 3.1: "Price per token" — $2.50.
    await page.checkTextContains(
      page.priceRow,
      formatPricePattern(data.newPrice.display),
      data.expected.newPrice,
    );
    // Шаги 4–6: техник A открывает "Refill balance", подтверждает пароль и вводит 1 токен.
    await page.openAddTokens();
    await page.fill(page.wizardStep.locator('input[name="tokensToAdd"]'), String(data.tokensToAdd));
    // 6.1: "Total cost" — $2.50.
    await page.checkText(
      page.findPairValue(data.totalCostLabel),
      new RegExp(`^\\s*${formatRegExpLiteral(data.totalCost)}\\s*$`),
      expectedResult,
    );
  }
}

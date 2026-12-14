import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CUSTOMER_FIRST_LOGIN as data } from '../testdata/customerFirstLogin.js';
import { WebPageObject } from './WebPageObject.js';

type CustomerFirstLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/customerFirstLoginFixtures.js').test>[2]
>[0];

/**
 * Страница входа и страница выбора портала кейса AA-900050-004.
 * Preconditions открывают "LOG IN TO EZ LYNK" в новом профиле браузера (без cookie); сценарий входит
 * кастомером из заявки PREP-NEW-900050-004 и проверяет блоки "TECHNICIAN" и "FLEET MANAGER";
 * Cleanup выходит кнопкой "Log out" страницы выбора портала и очищает cookie.
 */
export class CustomerFirstLoginPage extends WebPageObject {
  /** Email кастомера кейса из плейсхолдеров окружения. */
  readonly email = data.buildCustomerEmail();

  /**
   * Связывает страницу кейса с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(
    readonly page: Page,
    private readonly baseUrl: string,
  ) {
    super();
  }

  /**
   * Находит заголовок страницы входа "LOG IN TO EZ LYNK".
   * @returns Локатор заголовка.
   */
  get loginHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get loginPasswordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInSubmitButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит компонент страницы выбора портала.
   * @returns Локатор компонента.
   */
  get modeSelector(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит ссылки магазинов приложений: они отрисовываются после загрузки пользователя.
   * @returns Локатор ссылок.
   */
  get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]');
  }

  /**
   * Находит блок "TECHNICIAN" страницы выбора портала.
   * @returns Локатор блока.
   */
  get technicianBlock(): Locator {
    return this.page.locator('app-mode-selector .mode-content.mode-technician');
  }

  /**
   * Находит блок "FLEET MANAGER" страницы выбора портала.
   * @returns Локатор блока.
   */
  get fleetManagerBlock(): Locator {
    return this.page.locator('app-mode-selector .mode-content.mode-fleetmanager');
  }

  /**
   * Находит кнопку "Log out" страницы выбора портала.
   * @returns Локатор кнопки.
   */
  get chooserLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Находит заголовок блока страницы выбора портала.
   * @param block Локатор блока.
   * @returns Локатор заголовка блока.
   */
  findBlockHeader(block: Locator): Locator {
    return block.locator('.mode-info-header');
  }

  /**
   * Находит видимую кнопку "Access now" блока страницы выбора портала.
   * @param block Локатор блока.
   * @returns Локатор кнопки.
   */
  findAccessNowButton(block: Locator): Locator {
    return block.locator('app-button-icon:visible').filter({ hasText: data.texts.accessNow });
  }

  /**
   * Preconditions: новый профиль браузера без cookie, открыта страница "LOG IN TO EZ LYNK".
   * Аккаунт кастомера подготовлен по заявке PREP-NEW-900050-004 вне теста (только мобильное приложение).
   */
  async prepareCase(): Promise<void> {
    await this.page.context().clearCookies();
    await test.step(`Открыть страницу входа [путь=${data.routes.login}]`, async () => {
      await this.page.goto(new URL(data.routes.login, this.baseUrl).href, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.waitFor(this.loginEmailInput);
    await this.checkTextContains(this.loginHeader, data.texts.loginHeader);
  }

  /**
   * Ждёт задержку app-button от начала документа: клик раньше 300 мс после загрузки теряется.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает код ответа входа: OK для успешного входа, иначе поле error тела.
   * @param response Ответ POST /api/account/login.
   * @returns Код ответа.
   */
  async readLoginCode(response: Response): Promise<string> {
    if (response.ok()) return data.loginCodes.ok;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `HTTP ${response.status()}`;
  }

  /**
   * Шаг 3: нажимает "Log in" и дожидается портала. Отказ входа с кодом 401.0.10 означает,
   * что аккаунт кастомера из заявки не подготовлен, — это ошибка предусловия, а не ожидаемого результата.
   */
  async submitFirstLogin(): Promise<void> {
    await this.waitForClickDelay();
    const response = this.waitForResponse(
      this.page,
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.loginRequest.path &&
        r.request().method() === data.loginRequest.method,
    );
    await this.click(this.logInSubmitButton);
    const code = await this.readLoginCode(await response);
    if (code === data.loginCodes.unknown) {
      throw new Error(
        `Предусловие не выполнено: аккаунт кастомера кейса (заявка PREP-NEW-900050-004) не зарегистрирован, ` +
          `вход отклонён кодом ${code}`,
      );
    }
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}, код=${code}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Cleanup: выходит из аккаунта кнопкой "Log out" страницы выбора портала и очищает cookie,
   * чтобы следующий прогон снова был в новом профиле браузера. Сбой выхода записывается в аннотации.
   */
  async cleanUpCase(): Promise<void> {
    if (this.page.isClosed()) return;
    try {
      if (await this.chooserLogOutButton.isVisible()) {
        await this.click(this.chooserLogOutButton);
        await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
          await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
            timeout: data.pageLoadTimeoutMs,
          });
        });
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход со страницы выбора портала не выполнен: ${String(error)}`,
      });
    }
    await this.page.context().clearCookies();
  }

  /**
   * Сценарий AA-900050-004: кастомер из мобильного приложения впервые входит в AA web в новом профиле
   * браузера; открывается страница выбора портала с блоками "TECHNICIAN" и "FLEET MANAGER" и кнопками
   * "Access now".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCustomerFirstLogin({
    customerFirstLoginPage: customer,
    expectedResult,
  }: CustomerFirstLoginFixtures): Promise<void> {
    // Шаг 1: ввести Email кастомера.
    await customer.fill(customer.loginEmailInput, customer.email, { sensitive: true });
    // Шаг 2: ввести пароль.
    await customer.fill(customer.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await customer.submitFirstLogin();
    await customer.checkUrl(customer.page, data.onboardingUrl, {}, data.expected.chooser);
    await customer.checkTitle(
      customer.page,
      data.onboardingTitle,
      undefined,
      data.expected.chooser,
    );
    await customer.checkVisibility(customer.modeSelector, data.expected.chooser);
    await customer.waitFor(customer.storeLinks.first());
    await customer.checkText(
      customer.findBlockHeader(customer.technicianBlock),
      data.texts.technician,
      data.expected.technician,
    );
    await customer.checkVisibility(
      customer.findAccessNowButton(customer.technicianBlock),
      data.expected.technician,
    );
    await customer.checkText(
      customer.findBlockHeader(customer.fleetManagerBlock),
      data.texts.fleetManager,
      data.expected.fleetManager,
    );
    await customer.checkVisibility(
      customer.findAccessNowButton(customer.fleetManagerBlock),
      expectedResult,
    );
  }
}

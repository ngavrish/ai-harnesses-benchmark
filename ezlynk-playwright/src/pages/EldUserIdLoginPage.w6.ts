import { test, type Locator, type Page } from '@playwright/test';
import { ELD_USER_ID_LOGIN as data } from '../testdata/eldUserIdLogin.w6.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { ConfirmLoginSameServerPage } from './ConfirmLoginSameServerPage.js';
import { WebPageObject } from './WebPageObject.js';

type EldUserIdLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/eldUserIdLoginFixtures.w6.js').test>[2]
>[0];

/**
 * Подготовка логина кейса AA-900014-001 в отдельном профиле браузера: регистрация Email прогона
 * на "Create a login" и подтверждение кнопкой "Confirm login" письма "Confirm your EZ LYNK login".
 */
export class EldUserIdRegistrationPage extends ConfirmLoginSameServerPage {
  /**
   * Метка адреса кейса AA-900014-001.
   * @returns Метка без знака "+".
   */
  protected override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Preconditions: регистрирует Email прогона, открывает ссылку "Confirm login" из письма
   * и дожидается, пока вход этим аккаунтом станет успешным.
   */
  async registerConfirmedLogin(): Promise<void> {
    await this.prepareResendCase();
    const confirmLink = this.readConfirmLink(await this.readOriginalMail());
    await test.step(`Нажать кнопку письма [кнопка=${registration.confirmButton}, адресат=${this.email}]`, async () => {
      await this.page.goto(confirmLink, { timeout: data.pageLoadTimeoutMs });
    });
    await this.waitForConfirmedLogin();
    const code =
      await test.step(`Проверить вход подтверждённым аккаунтом [адрес=${this.loginApi.endpointUrl}]`, () =>
        this.readLoginErrorCode(this.email));
    if (code !== data.confirmedLoginCode) {
      throw new Error(`Предусловие не выполнено: логин кейса не подтверждён, код входа ${code}`);
    }
  }
}

/**
 * Страница "LOG IN TO EZ LYNK" и онбординг-страница выбора портала кейса AA-900014-001:
 * вход по ELD User ID в профиле браузера, где логин кейса ещё не авторизовывался.
 */
export class EldUserIdLoginPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей, адресом стенда и ELD User ID логина кейса.
   * @param page Браузерная страница теста (профиль без авторизации логина кейса).
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   * @param eldUserId ELD User ID логина кейса.
   */
  constructor(
    readonly page: Page,
    private readonly baseUrl: string,
    readonly eldUserId: string,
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
   * Находит поле "Email" формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле "Password" формы входа.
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
   * Находит компонент онбординг-страницы выбора портала.
   * @returns Локатор компонента.
   */
  get modeSelector(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит кнопку "Log out" онбординг-страницы.
   * @returns Локатор кнопки.
   */
  get chooserLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Preconditions: профиль браузера без cookie и хранилища, открыта страница "LOG IN TO EZ LYNK".
   */
  async prepareCase(): Promise<void> {
    await this.page.context().clearCookies();
    await test.step(`Открыть страницу входа [путь=${data.routes.login}]`, async () => {
      await this.page.goto(new URL(data.routes.login, this.baseUrl).href, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.waitFor(this.loginEmailInput);
  }

  /**
   * Шаг 3: дожидается задержки app-button, нажимает "Log in" и ждёт ответа входа.
   */
  async submitLogin(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
    const response = this.waitForResponse(
      this.page,
      (r) =>
        new URL(r.url()).pathname.toLowerCase() === data.loginRequest.path &&
        r.request().method() === data.loginRequest.method,
    );
    await this.click(this.logInSubmitButton);
    await response;
  }

  /**
   * Cleanup: выходит из аккаунта кнопкой "Log out" онбординг-страницы и очищает cookie.
   * Сбой выхода записывается в аннотации теста.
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
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    await this.page.context().clearCookies();
  }

  /**
   * Сценарий AA-900014-001: подтверждённый пользователь впервые в браузере входит по ELD User ID
   * и попадает на онбординг-страницу выбора портала.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEldUserIdLogin({
    eldUserIdLoginPage: login,
    expectedResult,
  }: EldUserIdLoginFixtures): Promise<void> {
    // Шаг 1: ELD User ID в поле "Email".
    await login.fill(login.loginEmailInput, login.eldUserId, { sensitive: true });
    await login.checkTextContains(
      login.loginHeader,
      data.texts.loginHeader,
      data.expected.loginForm,
    );
    await login.checkVisibility(
      [login.loginEmailInput, login.loginPasswordInput, login.logInSubmitButton],
      data.expected.loginForm,
    );

    // Шаг 2: пароль.
    await login.fill(login.loginPasswordInput, registration.credentials.password, {
      sensitive: true,
    });

    // Шаг 3: "Log in".
    await login.submitLogin();
    await login.checkUrl(login.page, data.onboardingUrl, {}, data.expected.onboarding);
    await login.checkTitle(login.page, data.onboardingTitle, undefined, data.expected.onboarding);
    await login.checkVisibility(login.modeSelector, expectedResult);
  }
}

import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { LoginApiError } from '../api/LoginApiClient.js';
import { createRunEmail } from '../testdata/runData.js';
import { WRONG_PASSWORD_LOGIN_TOOLTIP as data } from '../testdata/wrongPasswordLoginTooltip.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';
import { LoginPage } from './LoginPage.js';

type WrongPasswordLoginTooltipFixtures = Parameters<
  Parameters<typeof import('../testdata/wrongPasswordLoginTooltipFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" кейса AA-900013-004: вход подтверждённого пользователя с неверным
 * паролем и тултип иконки (!) в поле "Email". Логин кейса — адрес прогона +aa900013-4-<метка прогона>,
 * который регистрируется и подтверждается по письму в отдельном профиле браузера.
 */
export class WrongPasswordLoginTooltipPage extends LoginPage {
  readonly email: string;
  /** Отдельный профиль регистрации логина кейса; в Cleanup удаляет письма подтверждения. */
  registration: LoginBlockAccountPage | undefined;

  /**
   * Связывает страницу входа с браузерной страницей теста.
   * @param page Браузерная страница теста.
   * @param attempt Номер попытки теста в воркере (repeat-each и retry): у каждой свой логин.
   */
  constructor(page: Page, attempt: number) {
    super(page, new URL('/account/login', data.baseUrl).href);
    this.email = createRunEmail(attempt > 0 ? `${data.emailTag}-${attempt}` : data.emailTag);
  }

  /**
   * Находит иконку (!) в поле "Email".
   * @returns Локатор изображения иконки ошибки.
   */
  get emailErrorIcon(): Locator {
    return this.emailError.errorIconImage;
  }

  /**
   * Находит тултип иконки (!) поля "Email".
   * @returns Локатор содержимого тултипа.
   */
  get emailErrorTooltip(): Locator {
    return this.emailError.errorTipContent;
  }

  /**
   * Preconditions: в отдельном профиле браузера регистрирует логин кейса на "Create a login"
   * и подтверждает его кнопкой "Confirm login" письма "Confirm your EZ LYNK login"; затем в профиле
   * теста открывает "LOG IN TO EZ LYNK" без авторизации.
   * @param browser Браузер для отдельного профиля регистрации.
   */
  async prepareCase(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    try {
      const registration = new LoginBlockAccountPage(await context.newPage(), context.request);
      this.registration = registration;
      const code =
        await test.step(`Прочитать состояние логина кейса [адрес=${this.email}, ожидается=${data.wrongCredentialsError}]`, () =>
          registration.readLoginErrorCode(this.email));
      if (code !== data.wrongCredentialsError)
        throw new Error(`Логин кейса уже существует (ответ входа ${code}); нужен новый адрес`);
      await registration.registerAndConfirm(this.email).catch(async (error: unknown) => {
        // Стенд иногда не принимает регистрацию (5xx), не присылает письмо или не применяет ссылку
        // "Confirm login": повторная регистрация свободного или неподтверждённого адреса присылает
        // новое письмо.
        const retryCode =
          await test.step(`Прочитать состояние логина после подтверждения [адрес=${this.email}]`, () =>
            registration.readLoginErrorCode(this.email));
        if (!data.registrationRetryErrors.includes(retryCode)) throw error;
        await registration.registerAndConfirm(this.email);
      });
    } finally {
      await context.close();
    }
    await test.step(`Открыть страницу входа [адрес=${this.url}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Читает HTTP-статус запроса данных сессии в браузерном контексте теста; временную недоступность
   * стенда (5xx) переспрашивает, пока сервер не ответит по существу.
   * @returns Статус GET /api/web-application/operation/info.
   */
  readSessionInfoStatus(): Promise<number> {
    return test.step(`Отправить запрос данных сессии [адрес=${data.api.operationInfo}]`, async () => {
      let status = 0;
      await expect
        .poll(
          async () => {
            const response = await this.page.request.get(
              new URL(data.api.operationInfo, data.baseUrl).href,
            );
            status = response.status();
            return status;
          },
          { timeout: data.serverRecoveryMs },
        )
        .toBeLessThan(data.serverErrorStatus)
        .catch(() => undefined);
      return status;
    });
  }

  /**
   * Сценарий AA-900013-004: вход подтверждённого пользователя с неверным паролем не создаёт сессию,
   * в поле "Email" появляется иконка (!), по нажатию на неё — тултип о проверке Email и пароля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkWrongPasswordLoginTooltip({
    wrongPasswordLoginTooltipPage: login,
    expectedResult,
  }: WrongPasswordLoginTooltipFixtures): Promise<void> {
    await login.checkVisibility(
      [login.emailInput, login.passwordInput, login.logInButton],
      data.expected.form,
    );

    // Шаги 1–2: Email и неверный Password.
    await login.fill(login.emailInput, login.email, { sensitive: true });
    await login.fill(login.passwordInput, data.wrongPassword, { sensitive: true });

    // Шаг 3: Log in (app-button теряет клик раньше 300 мс после загрузки страницы).
    await login.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    const loginResponse = login.waitForResponse(login.page, (response) =>
      response.url().includes(data.api.login),
    );
    await login.click(login.logInButton);
    const response = await loginResponse;
    const loginBody = LoginApiError.safeParse(await response.json());
    await login.checkEqual(
      response.status(),
      data.rejectedLoginStatus,
      'HTTP-статус ответа POST /api/account/login',
      data.expected.noSession,
    );
    await login.checkEqual(
      loginBody.data?.error,
      data.wrongCredentialsError,
      'Код ошибки ответа POST /api/account/login',
      data.expected.noSession,
    );
    await login.checkEqual(
      await login.readSessionInfoStatus(),
      data.unauthorizedStatus,
      'HTTP-статус GET /api/web-application/operation/info в браузере теста',
      data.expected.noSession,
    );
    await login.checkUrl(login.page, data.loginPath, {}, data.expected.noSession);
    await login.checkVisibility(login.emailErrorIcon, data.expected.icon);
    await login.checkAttribute(
      login.emailErrorIcon,
      'src',
      data.errorIconSource,
      {},
      data.expected.icon,
    );

    // Шаг 4: нажатие на иконку (!) в поле "Email".
    await login.click(login.emailErrorIcon);
    await login.checkVisibility(login.emailErrorTooltip, data.expected.tooltip);
    await login.checkText(login.emailErrorTooltip, data.tooltip, expectedResult);
  }
}

import { test, type Browser } from '@playwright/test';
import { FIRST_LOGIN_ONBOARDING as baseData } from '../testdata/firstLoginOnboarding.js';
import { ELD_USER_ID_LOGIN as data } from '../testdata/eldUserIdLogin.js';
import { FirstLoginOnboardingPage } from './FirstLoginOnboardingPage.js';

type EldUserIdLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/eldUserIdLoginFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и онбординг-страница кейса AA-900014-001: вход по ELD User ID.
 * Preconditions и Cleanup — как в AA-900013-001, но с меткой адреса +aa900014.
 */
export class EldUserIdLoginPage extends FirstLoginOnboardingPage {
  private recordedEldUserId = '';

  /**
   * ELD User ID Email кейса, записанный в ELD (Preconditions).
   * @returns ELD User ID.
   */
  get eldUserId(): string {
    return this.recordedEldUserId;
  }

  /** Метка кейса AA-900014-001 в Email. */
  protected override readonly emailTag: string = data.emailTag;

  /**
   * Preconditions: сначала читает записанный в ELD ELD User ID, затем регистрирует и подтверждает
   * логин кейса и открывает страницу входа в чистом профиле.
   * @param browser Браузер для отдельного профиля регистрации.
   * @param attempt Номер попытки теста в воркере.
   */
  override async prepareCase(browser: Browser, attempt: number): Promise<void> {
    this.recordedEldUserId =
      await test.step(`Прочитать записанный в ELD ELD User ID [переменная=${data.eldUserIdEnv}]`, () => {
        if (!data.eldUserId) throw new Error(data.missingEldUserIdMessage);
        return data.eldUserId;
      });
    await super.prepareCase(browser, attempt);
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
    await login.fill(login.emailInput, login.eldUserId, { sensitive: true });
    await login.checkText(login.pageHeader, baseData.loginHeader, data.expected.loginForm);
    await login.checkVisibility(
      [login.emailInput, login.passwordInput, login.logInButton],
      data.expected.loginForm,
    );

    // Шаг 2: Password.
    await login.fill(login.passwordInput, baseData.credentials.password, { sensitive: true });

    // Шаг 3: Log in (app-button теряет клик раньше 300 мс после загрузки страницы).
    await login.page.waitForFunction((ms) => performance.now() >= ms, baseData.buttonClickDelayMs);
    await login.click(login.logInButton);
    await test.step(`Дождаться перехода в портал [путь=${baseData.routes.portal}]`, () =>
      login.page.waitForURL((url) => url.pathname.startsWith(baseData.routes.portal), {
        timeout: baseData.pageTimeoutMs,
        waitUntil: 'commit',
      }));
    await login.checkUrl(login.page, baseData.routes.onboarding, {}, data.expected.onboarding);
    await login.checkTitle(
      login.page,
      baseData.onboardingTitle,
      'Заголовок онбординг-страницы',
      data.expected.onboarding,
    );
    await login.checkVisibility(
      baseData.portals.map((portal) => login.getPortalAccessButton(portal)),
      expectedResult,
    );
  }
}

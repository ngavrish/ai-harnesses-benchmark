import { test, type Locator } from '@playwright/test';
import { FLEET_MANAGER_RETURN_LOGIN as data } from '../testdata/fleetManagerReturnLogin.js';
import { FleetManagerPortalChooserPage } from './FleetManagerPortalChooserPage.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type FleetManagerReturnLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetManagerReturnLoginFixtures.js').test>[2]
>[0];

/**
 * Страница входа и портал флит-менеджера кейса AA-900056-002.
 * Preconditions выполняются в контексте браузера самого теста (текущий профиль браузера):
 * регистрация и подтверждение логина с меткой прогона, вход, "Access now" в блоке FLEET MANAGER
 * и выход через меню пользователя без очистки cookie, чтобы профиль браузера помнил портал.
 * Сценарий входит повторно и проверяет, что страница выбора портала пропущена и открыта "Logs".
 */
export class FleetManagerReturnLoginPage extends FleetManagerPortalChooserPage {
  /** Строит адрес флит-менеджера кейса (+aa900056-fm-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит блоки TECHNICIAN и FLEET MANAGER страницы выбора портала.
   * @returns Локатор блоков.
   */
  get portalChooserBlocks(): Locator {
    return this.page.locator('.mode-technician, .mode-fleetmanager');
  }

  /**
   * Находит заголовок портала в шапке.
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Preconditions в текущем профиле браузера: регистрирует и подтверждает свободный логин кейса,
   * входит, нажимает "Access now" в блоке FLEET MANAGER, выходит через меню пользователя
   * и проверяет, что профиль браузера сохранил историю входов; затем ждёт страницу "LOG IN TO EZ LYNK".
   */
  async prepareReturnLogin(): Promise<void> {
    // Регистрация идёт на той же странице: письма подтверждения удаляет Cleanup этой страницы регистрации.
    const registrant = new GuestTechnicianRegistrationPage(this.page, data.readEnv('WEB_BASE_URL'));
    this.registrant = registrant;
    this.technicianRegistrant = this;
    this.email = await this.registerCaseEmail(registrant);
    const cookies = await this.page.context().cookies();
    await this.checkEqual(
      cookies.some((cookie) => cookie.name === data.signHistoryCookie),
      true,
      `Профиль браузера хранит cookie ${data.signHistoryCookie} после выхода`,
    );
    await this.checkText(this.pageHeader, data.texts.loginHeader);
  }

  /**
   * Шаг 3: нажимает "Log in" после задержки app-button и дожидается ухода со страницы входа, загрузки
   * пользователя и появления либо страницы выбора портала, либо ссылки "Logs" портала флит-менеджера.
   * Куда именно привёл вход, проверяют пункты 3.1 и 3.2.
   */
  async submitReturnLogin(): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await test.step(`Дождаться портала после входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => !url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.logsLink
        .or(this.portalChooserBlocks.first())
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Cleanup: выходит из портала флит-менеджера через меню пользователя, если он открыт; иначе — базовый
   * выход (страница выбора портала или сброс сессии). Затем удаляет письма подтверждения кейса.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.logsLink.isVisible())) {
      await this.logOutOfFleetManagerPortal();
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900056-002: повторный вход флит-менеджера, ранее выбравшего портал флит-менеджера
   * в этом профиле браузера, не показывает страницу выбора портала и открывает "Logs".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetManagerReturnLogin({
    fleetManagerReturnLoginPage: relogin,
    expectedResult,
  }: FleetManagerReturnLoginFixtures): Promise<void> {
    // Шаг 1: ввести Email.
    await relogin.fill(relogin.loginEmailInput, relogin.email, { sensitive: true });
    // Шаг 2: ввести пароль.
    await relogin.fill(relogin.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await relogin.submitReturnLogin();
    await relogin.checkUrl(
      relogin.page,
      data.onboardingUrl,
      { not: true },
      data.expected.noChooser,
    );
    await relogin.checkElementCount(relogin.portalChooserBlocks, 0, data.expected.noChooser);
    await relogin.checkUrl(relogin.page, data.logsUrl, {}, data.expected.logs);
    await relogin.checkClass(relogin.logsLink, data.activeLinkClass, data.expected.logs);
    await relogin.checkText(relogin.portalTitle, data.fleetManagerPortalTitle, expectedResult);
  }
}

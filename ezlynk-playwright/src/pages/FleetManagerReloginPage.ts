import { test, type Browser } from '@playwright/test';
import { FLEET_MANAGER_RELOGIN as data } from '../testdata/fleetManagerRelogin.js';
import { GuestFleetManagerPortalPage } from './GuestFleetManagerPortalPage.js';

type FleetManagerReloginFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetManagerReloginFixtures.js').test>[2]
>[0];

/**
 * Страница входа и портал флит-менеджера кейса AA-900020-003.
 * Preconditions: логин регистрируется и подтверждается в отдельном профиле браузера, затем в профиле теста
 * выполняется вход, "Access now" в FLEET MANAGER и выход через меню пользователя с сохранением cookie
 * истории входа. Сценарий входит повторно и проверяет портал флит-менеджера, "Logs" и меню 9dot.
 * Cleanup (наследуется) закрывает 9dot, выходит из аккаунта и удаляет письма подтверждения.
 */
export class FleetManagerReloginPage extends GuestFleetManagerPortalPage {
  /** Метка кейса в Email флит-менеджера. */
  protected override readonly emailTag: string = data.emailTag;

  /**
   * Preconditions: регистрирует и подтверждает логин (наследуется), в профиле теста входит, выбирает
   * портал флит-менеджера и выходит через меню пользователя; открыта "LOG IN TO EZ LYNK".
   * @param browser Браузер для отдельного профиля регистрации.
   * @param attempt Номер попытки теста в воркере (repeat-each и retry): у каждой свой логин.
   */
  override async prepareCase(browser: Browser, attempt: number): Promise<void> {
    await super.prepareCase(browser, attempt);
    await this.fill(this.emailInput, this.email, { sensitive: true });
    await this.fill(this.passwordInput, data.password, { sensitive: true });
    await this.submitLogin();
    await this.selectFleetManagerPortal();
    // Выход без очистки cookie: история входа хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    await this.checkSignHistoryKept();
  }

  /**
   * Нажимает "Log in" после задержки app-button и дожидается любой страницы портала
   * (онбординг или портал флит-менеджера).
   */
  override async submitLogin(): Promise<void> {
    await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    await this.click(this.logInButton);
    await test.step(`Дождаться перехода в портал [путь=${data.routes.portal}]`, () =>
      this.page.waitForURL((url) => data.routes.portal.test(url.pathname), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      }));
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается формы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await this.waitFor(this.emailInput);
  }

  /** Проверяет, что после выхода в браузере осталась cookie истории входа (подготовка, не Expected result). */
  async checkSignHistoryKept(): Promise<void> {
    await test.step(`Проверить историю входа в браузере [cookie=${data.signHistoryCookie}]`, async () => {
      const cookies = await this.page.context().cookies();
      if (!cookies.some((cookie) => cookie.name === data.signHistoryCookie))
        throw new Error(`После выхода нет cookie ${data.signHistoryCookie}: портал не запомнен`);
    });
  }

  /**
   * Сценарий AA-900020-003: повторный вход флит-менеджера в том же браузере открывает ранее выбранный
   * портал флит-менеджера на "Logs"; меню 9dot предлагает самостоятельное создание аккаунта и не содержит
   * пунктов администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetManagerRelogin({
    fleetManagerReloginPage: relogin,
    expectedResult,
  }: FleetManagerReloginFixtures): Promise<void> {
    // Шаг 1: Email.
    await relogin.fill(relogin.emailInput, relogin.email, { sensitive: true });
    await relogin.checkText(relogin.pageHeader, data.loginHeader, data.expected.loginForm);
    await relogin.checkVisibility(
      [relogin.emailInput, relogin.passwordInput, relogin.logInButton],
      data.expected.loginForm,
    );

    // Шаг 2: Password.
    await relogin.fill(relogin.passwordInput, data.password, { sensitive: true });

    // Шаг 3: Log in.
    await relogin.submitLogin();
    await relogin.checkUrl(relogin.page, data.routes.logs, {}, data.expected.logs);
    await relogin.checkTitle(
      relogin.page,
      data.logsPageTitle,
      'Заголовок страницы "Logs"',
      data.expected.logs,
    );
    await relogin.checkText(relogin.portalTitle, data.fleetManagerPortalTitle, data.expected.logs);
    await relogin.checkVisibility(relogin.logsList, data.expected.logs);
    await relogin.checkClass(relogin.logsLink, data.activeLinkClass, data.expected.logs);
    await relogin.checkVisibility(relogin.switchPortalToggle, data.expected.nineDot);
    const position = await relogin.readSwitchPortalTogglePosition();
    await relogin.checkMinimum(
      position.x,
      position.halfWidth,
      'Левая координата иконки 9dot (правая половина окна)',
      data.expected.nineDot,
    );
    await relogin.checkBelow(
      position.y,
      data.topAreaMaxY,
      'Верхняя координата иконки 9dot (верх страницы)',
      data.expected.nineDot,
    );

    // Шаг 4: нажать 9dot.
    await relogin.openSwitchPortalMenu();
    await relogin.checkVisibility(relogin.technicianPortal, data.expected.mainCompany);
    const roles = await relogin.readAccountRoles();
    await relogin.checkEqual(
      roles.some((role) => data.roles.technician.test(role)),
      false,
      'Наличие аккаунта техника (пункт меню создаёт аккаунт)',
      data.expected.mainCompany,
    );
    await relogin.checkPatternAbsent(
      await relogin.readSwitchPortalMenuText(),
      data.forbiddenPortals,
      'Текст меню 9dot',
      expectedResult,
    );
  }
}

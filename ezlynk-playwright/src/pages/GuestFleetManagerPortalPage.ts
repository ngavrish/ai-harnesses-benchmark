import { test, type Locator } from '@playwright/test';
import { GUEST_FLEET_MANAGER_PORTAL as data } from '../testdata/guestFleetManagerPortal.js';
import { GuestTechnicianPortalPage } from './GuestTechnicianPortalPage.js';

type GuestFleetManagerPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/guestFleetManagerPortalFixtures.js').test>[2]
>[0];

/**
 * Страница входа, онбординг-страница и портал флит-менеджера кейса AA-900020-002.
 * Preconditions (наследуются): логин драйвера регистрируется и подтверждается в отдельном профиле браузера,
 * в профиле теста открыта "LOG IN TO EZ LYNK". Сценарий выбирает портал флит-менеджера и проверяет гостевого
 * флит-менеджера, страницу "Logs" и меню 9dot. Cleanup (наследуется) закрывает 9dot и выходит из аккаунта.
 */
export class GuestFleetManagerPortalPage extends GuestTechnicianPortalPage {
  /** Метка кейса в Email драйвера. */
  protected override readonly emailTag: string = data.emailTag;

  /**
   * Находит список логов страницы "Logs".
   * @returns Локатор списка.
   */
  get logsList(): Locator {
    return this.page.locator('app-eld-log-list');
  }

  /**
   * Находит видимую ссылку Logs боковой панели.
   * @returns Локатор ссылки.
   */
  get logsLink(): Locator {
    return this.page.locator(`a[href="${data.routes.logsPath}"]:visible`).first();
  }

  /**
   * Находит пункт "Technician" меню 9dot (самостоятельное создание аккаунта).
   * @returns Локатор пункта.
   */
  get technicianPortal(): Locator {
    return this.switchPortalMenu
      .locator('.switch-portal .portal')
      .filter({ hasText: data.texts.technician });
  }

  /**
   * Шаг 4: после загрузки пользователя нажимает "Access now" в блоке FLEET MANAGER и дожидается
   * страницы "Logs" (после выбора страница перезагружается через "/").
   */
  async selectFleetManagerPortal(): Promise<void> {
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getPortalAccessButton(data.fleetManagerPortal));
    await test.step(`Дождаться страницы портала [путь=${data.routes.logsPath}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.logsPath), {
        timeout: data.pageTimeoutMs,
      });
      await this.logsLink.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900020-002: драйвер без аккаунта флит-менеджера впервые входит, выбирает портал
   * флит-менеджера; создаётся гостевой флит-менеджер, открывается "Logs", меню 9dot предлагает
   * самостоятельное создание аккаунта и не содержит пунктов администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestFleetManagerPortal({
    guestFleetManagerPortalPage: portal,
    expectedResult,
  }: GuestFleetManagerPortalFixtures): Promise<void> {
    // Шаг 1: Email.
    await portal.fill(portal.emailInput, portal.email, { sensitive: true });
    await portal.checkText(portal.pageHeader, data.loginHeader, data.expected.loginForm);
    await portal.checkVisibility(
      [portal.emailInput, portal.passwordInput, portal.logInButton],
      data.expected.loginForm,
    );

    // Шаг 2: Password.
    await portal.fill(portal.passwordInput, data.password, { sensitive: true });

    // Шаг 3: Log in.
    await portal.submitLogin();
    await portal.checkUrl(portal.page, data.routes.onboarding, {}, data.expected.onboarding);
    await portal.checkTitle(
      portal.page,
      data.onboardingTitle,
      'Заголовок онбординг-страницы',
      data.expected.onboarding,
    );
    await portal.checkVisibility(
      portal.getPortalAccessButton(data.fleetManagerPortal),
      data.expected.onboarding,
    );
    // Precondition: до выбора портала у драйвера нет аккаунта флит-менеджера.
    const rolesBefore = await portal.readAccountRoles();
    await portal.checkEqual(
      rolesBefore.some((role) => data.roles.anyFleetManager.test(role)),
      false,
      `Аккаунт флит-менеджера до выбора портала (роли: ${rolesBefore.join(', ') || 'нет'})`,
    );

    // Шаг 4: выбрать портал флит-менеджера.
    await portal.selectFleetManagerPortal();
    await portal.checkContains(
      await portal.readAccountRoles(),
      data.roles.guestFleetManager,
      'Роли аккаунтов драйвера после выбора портала флит-менеджера',
      data.expected.guestCreated,
    );
    await portal.checkUrl(portal.page, data.routes.logs, {}, data.expected.logs);
    await portal.checkText(portal.portalTitle, data.fleetManagerPortalTitle, data.expected.logs);
    await portal.checkVisibility(portal.logsList, data.expected.logs);
    await portal.checkClass(portal.logsLink, data.activeLinkClass, data.expected.logs);
    await portal.checkVisibility(portal.switchPortalToggle, data.expected.nineDot);
    const position = await portal.readSwitchPortalTogglePosition();
    await portal.checkMinimum(
      position.x,
      position.halfWidth,
      'Левая координата иконки 9dot (правая половина окна)',
      data.expected.nineDot,
    );
    await portal.checkBelow(
      position.y,
      data.topAreaMaxY,
      'Верхняя координата иконки 9dot (верх страницы)',
      data.expected.nineDot,
    );

    // Шаг 5: нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkVisibility(portal.technicianPortal, data.expected.mainCompany);
    const roles = await portal.readAccountRoles();
    await portal.checkEqual(
      roles.some((role) => data.roles.technician.test(role)),
      false,
      'Наличие аккаунта техника (пункт меню создаёт аккаунт)',
      data.expected.mainCompany,
    );
    await portal.checkPatternAbsent(
      await portal.readSwitchPortalMenuText(),
      data.forbiddenPortals,
      'Текст меню 9dot',
      expectedResult,
    );
  }
}

import { test, type Locator } from '@playwright/test';
import { GUEST_TECHNICIAN_PORTAL as data } from '../testdata/guestTechnicianPortal.js';
import { FirstLoginOnboardingPage } from './FirstLoginOnboardingPage.js';

type GuestTechnicianPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianPortalFixtures.js').test>[2]
>[0];

/** Ответ GET /api/web-application/operation/info: аккаунты пользователя по реалмам. */
type OperationInfo = {
  realms?: { userAccounts?: { roleRealm?: { alias?: string } }[] }[];
};

/**
 * Страница входа, онбординг-страница и портал техника кейса AA-900020-001.
 * Preconditions (наследуются): логин кастомера регистрируется и подтверждается в отдельном профиле браузера,
 * в профиле теста открыта "LOG IN TO EZ LYNK". Сценарий выбирает портал техника и проверяет гостевого
 * техника, страницу "Customers" и меню 9dot. Cleanup закрывает 9dot и выходит из аккаунта.
 */
export class GuestTechnicianPortalPage extends FirstLoginOnboardingPage {
  /** Метка кейса в Email кастомера. */
  protected override readonly emailTag: string = data.emailTag;

  /**
   * Находит ссылки магазинов приложений онбординг-страницы (признак загрузки пользователя).
   * @returns Локатор ссылок.
   */
  get storeLinks(): Locator {
    return this.page.locator(data.storeLinksSelector);
  }

  /**
   * Находит заголовок портала в шапке (" TECHNICIAN ").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит список кастомеров страницы "Customers".
   * @returns Локатор списка.
   */
  get customersList(): Locator {
    return this.page.locator('app-customers-list');
  }

  /**
   * Находит видимую ссылку Customers боковой панели.
   * @returns Локатор ссылки.
   */
  get customersLink(): Locator {
    return this.page.locator(`a[href="${data.routes.customersPath}"]:visible`).first();
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит кнопку меню 9dot в шапке портала.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит открытое меню 9dot.
   * @returns Локатор меню.
   */
  get switchPortalMenu(): Locator {
    return this.page.locator('.switch-portal-container');
  }

  /**
   * Находит названия пунктов открытого меню 9dot.
   * @returns Локатор названий пунктов.
   */
  get portalNames(): Locator {
    return this.switchPortalMenu.locator('.switch-portal .portal .portal-name');
  }

  /**
   * Находит пункт "Fleet Manager" меню 9dot (создание аккаунта main company).
   * @returns Локатор пункта.
   */
  get fleetManagerPortal(): Locator {
    return this.switchPortalMenu
      .locator('.switch-portal .portal')
      .filter({ hasText: data.texts.fleetManager });
  }

  /**
   * Находит шапку меню пользователя портала.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Читает алиасы ролей аккаунтов пользователя (GET operation/info в сессии теста).
   * @returns Список алиасов ролей.
   */
  async readAccountRoles(): Promise<string[]> {
    return test.step(`Прочитать аккаунты пользователя [запрос=${data.routes.info}]`, async () => {
      const response = await this.readAppLoadResponse(this.page, data.routes.info, this.page.url());
      if (!response.isOk) throw new Error(`GET ${data.routes.info}: HTTP ${response.status}`);
      const info = response.body as OperationInfo;
      return (info.realms ?? []).flatMap((realm) =>
        (realm.userAccounts ?? []).map((account) => account.roleRealm?.alias ?? ''),
      );
    });
  }

  /**
   * Читает положение иконки 9dot относительно окна.
   * @returns Левая и верхняя координаты иконки и половина ширины окна.
   */
  async readSwitchPortalTogglePosition(): Promise<{ x: number; y: number; halfWidth: number }> {
    return test.step(`Прочитать положение элемента [локатор=${this.switchPortalToggle}]`, async () => {
      const box = await this.switchPortalToggle.boundingBox();
      if (!box) throw new Error('Иконка 9dot не отрисована');
      const width = await this.page.evaluate(() => window.innerWidth);
      return { x: box.x, y: box.y, halfWidth: width / 2 };
    });
  }

  /**
   * Шаг 3: нажимает "Log in" после задержки app-button и дожидается онбординг-страницы.
   */
  async submitLogin(): Promise<void> {
    await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    await this.click(this.logInButton);
    await test.step(`Дождаться перехода в портал [путь=${data.routes.portal}]`, () =>
      this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      }));
  }

  /**
   * Шаг 4: после загрузки пользователя нажимает "Access now" в блоке TECHNICIAN и дожидается
   * страницы "Customers" (после выбора страница перезагружается через "/").
   */
  async selectTechnicianPortal(): Promise<void> {
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getPortalAccessButton(data.technicianPortal));
    await test.step(`Дождаться страницы портала [путь=${data.routes.customersPath}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.customersPath), {
        timeout: data.pageTimeoutMs,
      });
      await this.customersLink.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /** Шаг 5: закрывает подсказку переключения приложений, если она есть, и открывает меню 9dot. */
  async openSwitchPortalMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.portalNames.first());
  }

  /**
   * Читает весь текст открытого меню 9dot (заголовок и все пункты).
   * @returns Текст меню.
   */
  readSwitchPortalMenuText(): Promise<string> {
    return test.step(`Прочитать текст меню 9dot [локатор=${this.switchPortalMenu}]`, () =>
      this.switchPortalMenu.innerText());
  }

  /**
   * Cleanup: закрывает меню 9dot, выходит из аккаунта через меню пользователя (гостевой техник
   * не удаляется), затем выполняет уборку родителя (выход с онбординга, cookie, письма).
   * Сбой выхода не скрывает ошибку теста и записывается в аннотации.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (await this.switchPortalMenu.isVisible()) {
        await this.click(this.switchPortalToggle);
        await this.waitFor(this.switchPortalMenu, 'hidden');
      }
      if (await this.userMenuHeader.isVisible()) {
        await this.closeSwitchAppsHint();
        await this.click(this.userMenuHeader);
        await this.click(this.logOutMenuItem);
        await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, () =>
          this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
            timeout: data.pageTimeoutMs,
          }));
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Меню 9dot не закрыто или выход не выполнен: ${String(error)}`,
      });
    }
    await super.cleanUpCase();
  }

  /**
   * Сценарий AA-900020-001: кастомер без аккаунта техника впервые входит, выбирает портал техника;
   * создаётся гостевой техник, открывается "Customers", меню 9dot предлагает создание main company
   * и не содержит пунктов администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestTechnicianPortal({
    guestTechnicianPortalPage: portal,
    expectedResult,
  }: GuestTechnicianPortalFixtures): Promise<void> {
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
      portal.getPortalAccessButton(data.technicianPortal),
      data.expected.onboarding,
    );
    // Precondition: до выбора портала у кастомера нет аккаунта техника.
    const rolesBefore = await portal.readAccountRoles();
    await portal.checkEqual(
      rolesBefore.some((role) => data.roles.anyTechnician.test(role)),
      false,
      `Аккаунт техника до выбора портала (роли: ${rolesBefore.join(', ') || 'нет'})`,
    );

    // Шаг 4: выбрать портал техника.
    await portal.selectTechnicianPortal();
    await portal.checkContains(
      await portal.readAccountRoles(),
      data.roles.guestTechnician,
      'Роли аккаунтов кастомера после выбора портала техника',
      data.expected.guestCreated,
    );
    await portal.checkUrl(portal.page, data.routes.customers, {}, data.expected.customers);
    await portal.checkTitle(
      portal.page,
      data.customersPageTitle,
      'Заголовок страницы "Customers"',
      data.expected.customers,
    );
    await portal.checkText(portal.portalTitle, data.technicianPortalTitle, data.expected.customers);
    await portal.checkVisibility(portal.customersList, data.expected.customers);
    await portal.checkClass(portal.customersLink, data.activeLinkClass, data.expected.customers);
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
    await portal.checkVisibility(portal.fleetManagerPortal, data.expected.mainCompany);
    const roles = await portal.readAccountRoles();
    await portal.checkEqual(
      roles.some((role) => data.roles.fleetManager.test(role)),
      false,
      'Наличие аккаунта Fleet Manager (пункт меню создаёт main company)',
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

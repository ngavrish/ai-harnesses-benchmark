import { test, type Locator } from '@playwright/test';
import { TECHNICIAN_RELOGIN as data } from '../testdata/technicianRelogin.w6-1.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.w4.w6-1.js';

type TechnicianReloginFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianReloginFixtures.w6-1.js').test>[2]
>[0];

/**
 * Страница входа и портал техника кейса AA-900015-001.
 * Preconditions готовят подтверждённого техника (регистрация, письмо подтверждения по IMAP, "Access now"
 * в TECHNICIAN, форма "Fill in to complete the registration") и выходят через меню пользователя,
 * сохраняя cookie SignHistory с выбранным порталом; сценарий входит повторно и проверяет портал техника,
 * страницу "Customers" и меню 9dot; Cleanup закрывает 9dot, выходит из аккаунта и удаляет письма.
 */
export class TechnicianReloginPage extends CustomersEmptyListPage {
  /** Роли аккаунтов из ответа GET operation/info, который приложение отправило после "Log in". */
  protected reloginRoles?: Promise<string[]>;

  /**
   * Построитель адресов техника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит видимую ссылку Customers боковой панели: первой в DOM может идти скрытая ссылка старой панели.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит заголовок страницы входа "LOG IN TO EZ LYNK".
   * @returns Локатор заголовка.
   */
  get loginHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит заголовок портала в шапке (" technician | <Name displayed> ").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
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
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает кнопки справа вверху.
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
    return this.page.locator('.switch-portal-container .switch-portal .portal .portal-name');
  }

  /**
   * Находит пункт "Fleet Manager" меню 9dot (создание аккаунта main company).
   * @returns Локатор пункта.
   */
  get fleetManagerPortal(): Locator {
    return this.page
      .locator('.switch-portal-container .switch-portal .portal')
      .filter({ hasText: data.texts.fleetManager });
  }

  /**
   * Preconditions: подтверждённый техник кейса выбрал портал техника в текущем браузере
   * и вышел из аккаунта через меню пользователя; открыта страница "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    // Выход без clearCookies: cookie SignHistory хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    await this.loginEmailInput.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Шаг 3: нажимает "Log in" после задержки app-button и дожидается портала и загрузки пользователя.
   */
  async submitRelogin(): Promise<void> {
    await this.waitForClickDelay();
    this.reloginRoles = this.waitForAccountRoles();
    this.reloginRoles.catch(() => undefined);
    await this.click(this.logInSubmitButton);
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Шаг 4: закрывает подсказку переключения приложений, если она есть, и открывает меню 9dot. */
  async openSwitchPortalMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu);
  }

  /**
   * Читает весь текст открытого меню 9dot (заголовок и все пункты) после отрисовки пунктов.
   * @returns Текст меню.
   */
  async readSwitchPortalMenuText(): Promise<string> {
    await this.waitFor(this.portalNames.first());
    return test.step(`Прочитать текст меню 9dot [локатор=${this.switchPortalMenu}]`, () =>
      this.switchPortalMenu.innerText());
  }

  /**
   * Проверяет наличие у пользователя аккаунта Fleet Manager (роль eldFleetManager...) по ответу
   * GET operation/info, который приложение отправило после "Log in" (без перезагрузки открытого меню 9dot).
   * @returns true, если такой аккаунт есть.
   */
  async readHasFleetManagerAccount(): Promise<boolean> {
    const roles = this.reloginRoles ? await this.reloginRoles : await this.readAccountRoles();
    return roles.some((role) => data.fleetManagerRole.test(role));
  }

  /**
   * Cleanup: закрывает меню 9dot, выходит из аккаунта и удаляет письма подтверждения из ящика.
   * Сбой закрытия меню или выхода не скрывает ошибку теста и записывается в аннотации.
   */
  async cleanUpCase(): Promise<void> {
    try {
      if (await this.switchPortalMenu.isVisible()) {
        await this.click(this.switchPortalToggle);
        await this.waitFor(this.switchPortalMenu, 'hidden');
      }
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Меню 9dot не закрыто или выход не выполнен: ${String(error)}`,
      });
    }
    await this.cleanCase();
  }

  /**
   * Сценарий AA-900015-001: повторный вход техника, ранее выбравшего портал техника, открывает
   * "Customers" портала техника; меню 9dot предлагает "Fleet Manager" и не содержит пунктов
   * администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianRelogin({
    technicianReloginPage: relogin,
    expectedResult,
  }: TechnicianReloginFixtures): Promise<void> {
    // Шаги 1–2: ввести Email и пароль на странице "LOG IN TO EZ LYNK".
    await relogin.fill(relogin.loginEmailInput, relogin.email, { sensitive: true });
    await relogin.fill(relogin.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await relogin.checkTextContains(
      relogin.loginHeader,
      data.texts.loginHeader,
      data.expected.loginForm,
    );
    await relogin.checkVisibility(
      [relogin.loginEmailInput, relogin.loginPasswordInput, relogin.logInSubmitButton],
      data.expected.loginForm,
    );
    // Шаг 3: нажать "Log in".
    await relogin.submitRelogin();
    await relogin.checkUrl(relogin.page, data.customersUrl, {}, data.expected.customers);
    await relogin.checkVisibility(relogin.customersList, data.expected.customers);
    await relogin.checkText(
      relogin.portalTitle,
      data.technicianPortalTitle,
      data.expected.customers,
    );
    await relogin.checkClass(relogin.customersLink, data.activeLinkClass, data.expected.customers);
    await relogin.checkVisibility(relogin.switchPortalToggle, data.expected.nineDot);
    // Шаг 4: нажать 9dot.
    await relogin.openSwitchPortalMenu();
    await relogin.checkVisibility(relogin.fleetManagerPortal, data.expected.mainCompany);
    await relogin.checkEqual(
      await relogin.readHasFleetManagerAccount(),
      false,
      'Наличие аккаунта Fleet Manager у техника',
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

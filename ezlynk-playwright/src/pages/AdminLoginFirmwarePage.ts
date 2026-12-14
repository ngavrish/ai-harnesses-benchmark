import { test, type Locator, type Page } from '@playwright/test';
import {
  ADMIN_LOGIN_FIRMWARE,
  type AdminLoginFirmwareData,
} from '../testdata/adminLoginFirmware.js';
import { FIRST_LOGIN_ONBOARDING as loginData } from '../testdata/firstLoginOnboarding.js';
import { FirstLoginOnboardingPage } from './FirstLoginOnboardingPage.js';

type AdminLoginFirmwareFixtures = Parameters<
  Parameters<typeof import('../testdata/adminLoginFirmwareFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и портал администратора кейсов AA-900018-001 (администратор)
 * и AA-900018-002 (сотрудник поддержки), AA-900018-003 (администратор с историей входа в браузере),
 * AA-900018-004 (сотрудник поддержки с историей входа в браузере).
 * Preconditions: чистый профиль браузера (без cookie), открыта страница входа.
 * Cleanup: выход из аккаунта через меню пользователя.
 */
export class AdminLoginFirmwarePage extends FirstLoginOnboardingPage {
  /**
   * Создаёт страницу кейса входа в портал администратора.
   * @param page — Страница теста.
   * @param data — Данные кейса: администратор (AA-900018-001) или сотрудник поддержки (AA-900018-002).
   */
  constructor(
    page: Page,
    readonly data: AdminLoginFirmwareData = ADMIN_LOGIN_FIRMWARE,
  ) {
    super(page);
  }

  /**
   * Находит заголовок страницы портала ("Firmware Versions").
   * @returns Локатор заголовка.
   */
  get topBarTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит активный пункт "Firmware Versions" бокового меню портала администратора.
   * @returns Локатор пункта.
   */
  get firmwareSidebarItem(): Locator {
    return this.page.locator('a.sidebar-item.active').filter({
      has: this.page.locator('.sidebar-item-right', { hasText: this.data.texts.firmwareVersions }),
    });
  }

  /**
   * Находит иконку 9dot (переключатель порталов) в шапке.
   * @returns Локатор иконки.
   */
  get nineDotIcon(): Locator {
    return this.page.locator('app-switch-portal');
  }

  /**
   * Находит шапку меню пользователя в верхней правой части страницы.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункты меню пользователя.
   * @returns Локатор пунктов.
   */
  get userMenuItems(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu .menu-list-item a');
  }

  /**
   * Находит пункт "Log out" меню пользователя.
   * @returns Локатор пункта.
   */
  get logOutMenuItem(): Locator {
    return this.userMenuItems.filter({ hasText: this.data.texts.logOut });
  }

  /** Preconditions: новый профиль браузера без авторизации, открыта "LOG IN TO EZ LYNK". */
  async openLoginPage(): Promise<void> {
    const data = this.data;
    await test.step(`Открыть страницу входа [адрес=${data.routes.login}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(new URL(data.routes.login, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Preconditions AA-900018-003: в текущем профиле браузера пользователь ранее авторизовался и вышел
   * кнопкой выхода. Входит с открытой страницы "LOG IN TO EZ LYNK", дожидается портала и выходит через
   * меню пользователя — снова открыта страница входа в том же профиле браузера.
   */
  async logInAndOutBeforeCase(): Promise<void> {
    const data = this.data;
    await test.step(`Выполнить вход для истории входа в профиле браузера [путь=${data.routes.portal}]`, async () => {
      await this.fill(this.emailInput, data.credentials.email, { sensitive: true });
      await this.fill(this.passwordInput, data.credentials.password, { sensitive: true });
      await this.page.waitForFunction(
        (ms) => performance.now() >= ms,
        loginData.buttonClickDelayMs,
      );
      await this.click(this.logInButton);
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      });
      await this.userMenuHeader.waitFor({ timeout: data.pageTimeoutMs });
    });
    await this.logOutAdmin();
    await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
  }

  /** Cleanup: выходит из аккаунта администратора или сотрудника поддержки через меню пользователя. */
  async logOutAdmin(): Promise<void> {
    const data = this.data;
    await test.step(`Нажать выход из аккаунта [пункт=${data.texts.logOut}]`, async () => {
      if (!(await this.userMenuHeader.isVisible())) return;
      if (!(await this.logOutMenuItem.isVisible())) await this.click(this.userMenuHeader);
      await this.click(this.logOutMenuItem);
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Сценарий AA-900018-001/002: администратор или сотрудник поддержки входит в новом профиле браузера
   * и сразу попадает на "Firmware Versions" портала администратора; иконки 9dot и действий создания
   * аккаунтов нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminLoginFirmware({
    adminLoginFirmwarePage: admin,
    expectedResult,
  }: AdminLoginFirmwareFixtures): Promise<void> {
    const data = admin.data;
    // Шаг 1: Email.
    await admin.fill(admin.emailInput, data.credentials.email, { sensitive: true });
    await admin.checkText(admin.pageHeader, loginData.loginHeader, data.expected.loginForm);
    await admin.checkVisibility(
      [admin.emailInput, admin.passwordInput, admin.logInButton],
      data.expected.loginForm,
    );

    // Шаг 2: Password.
    await admin.fill(admin.passwordInput, data.credentials.password, { sensitive: true });

    // Шаг 3: Log in (app-button теряет клик раньше 300 мс после загрузки страницы).
    await admin.page.waitForFunction((ms) => performance.now() >= ms, loginData.buttonClickDelayMs);
    await admin.click(admin.logInButton);
    await test.step(`Дождаться перехода в портал [путь=${data.routes.portal}]`, () =>
      admin.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      }));
    await admin.checkUrl(admin.page, data.routes.firmware, {}, data.expected.firmware);
    await admin.checkText(admin.topBarTitle, data.texts.firmwareVersions, data.expected.firmware);
    await admin.checkVisibility(admin.firmwareSidebarItem, data.expected.firmware);

    // Шаг 4: верхняя правая часть страницы (шапка с меню пользователя загружена).
    await admin.checkVisibility(admin.userMenuHeader, data.expected.noNineDot);
    await admin.checkElementCount(admin.nineDotIcon, 0, data.expected.noNineDot);

    // 4.2: в верхней правой части нет действий создания аккаунтов — ни 9dot, ни пунктов меню пользователя.
    await admin.click(admin.userMenuHeader);
    await admin.checkVisibility(admin.logOutMenuItem, data.expected.noAccountCreation);
    await admin.checkElementCount(
      admin.userMenuItems.filter({ hasText: data.accountCreationItems }),
      0,
      expectedResult,
    );
  }
}

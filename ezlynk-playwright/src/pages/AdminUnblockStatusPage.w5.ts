import { expect, test, type Locator } from '@playwright/test';
import { ADMIN_UNBLOCK_STATUS as data } from '../testdata/adminUnblockStatus.w5.js';
import { LOGIN_UNBLOCK as unblock } from '../testdata/loginUnblock.w5.js';
import { LoginUnblockPage } from './LoginUnblockPage.w5.js';

type AdminUnblockStatusFixtures = Parameters<
  Parameters<typeof import('../testdata/adminUnblockStatusFixtures.w5.js').test>[2]
>[0];

/**
 * Страница входа, портал администратора и портал техника кейса AA-900026-001 в одном браузере теста.
 * Preconditions (как в AA-900025-001): подтверждённый техник выбрал портал техника, вышел через меню
 * пользователя и заблокирован десятью неверными паролями "Wrong900026!". В том же браузере
 * администратор находит пользователя лупой по полному Email и выбирает "Active" в дропдауне "Status".
 */
export class AdminUnblockStatusPage extends LoginUnblockPage {
  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Неверный пароль Preconditions кейса.
   * @returns "Wrong900026!".
   */
  override get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Находит заголовок страницы портала администратора в шапке ("Firmware Versions").
   * @returns Локатор заголовка.
   */
  get topBarTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит иконку лупы в шапке портала администратора.
   * @returns Локатор иконки.
   */
  get searchIcon(): Locator {
    return this.page.locator('img[alt="Search icon"]').first();
  }

  /**
   * Находит поле поиска пользователя (до нажатия на лупу прозрачно).
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('#searchFormInput');
  }

  /**
   * Находит заголовок страницы результатов поиска.
   * @returns Локатор заголовка.
   */
  get searchHeader(): Locator {
    return this.page.locator('.global-search-list__header-text');
  }

  /**
   * Находит поле "Status" карточки пользователя в результатах поиска.
   * @returns Локатор поля.
   */
  get statusField(): Locator {
    return this.page.locator('.global-search-list__info-item').filter({
      has: this.page.locator('.global-search-list__info-label', {
        hasText: unblock.texts.statusLabel,
      }),
    });
  }

  /**
   * Находит дропдаун поля "Status" (открывается нажатием на текущее значение).
   * @returns Локатор дропдауна.
   */
  get statusDropdown(): Locator {
    return this.statusField.locator('app-admin-company-status-dropdown app-dropdown-match');
  }

  /**
   * Находит текущее значение дропдауна "Status".
   * @returns Локатор значения.
   */
  get statusValue(): Locator {
    return this.statusDropdown.locator('.content');
  }

  /**
   * Находит пункт "Active" открытого дропдауна "Status".
   * @returns Локатор пункта.
   */
  get activeStatusItem(): Locator {
    return this.statusField
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.active}\\s*$`) });
  }

  /**
   * Строит ожидаемый заголовок результатов поиска по фактическому Email пользователя.
   * @returns "Search result for “<Email>”".
   */
  get expectedSearchHeader(): string {
    return `${data.texts.searchHeaderPrefix}${this.caseEmail}${data.texts.searchHeaderSuffix}`;
  }

  /**
   * Шаги 1–3: вводит Email и пароль администратора, нажимает "Log in" и ждёт "Firmware Versions".
   */
  async submitAdminLogin(): Promise<void> {
    await this.fill(this.loginEmailInput, unblock.admin.email, { sensitive: true });
    await this.fill(this.loginPasswordInput, unblock.admin.password, { sensitive: true });
    await this.waitForClickDelay();
    await this.click(this.logInButton);
    await test.step(`Дождаться портала администратора [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL(data.routes.firmware, { timeout: unblock.pageTimeoutMs });
      await this.topBarTitle.waitFor({ timeout: unblock.pageTimeoutMs });
    });
  }

  /**
   * Читает прозрачность поля поиска: до нажатия на лупу поле в DOM, но невидимо (opacity 0).
   * @returns Значение CSS opacity.
   */
  readSearchInputOpacity(): Promise<string> {
    return test.step(`Прочитать прозрачность поля поиска [локатор=${this.searchInput}]`, async () => {
      let opacity = '';
      // Поле появляется CSS-анимацией: ждём, пока прозрачность установится; итог фиксирует проверка 4.1.
      await expect
        .poll(
          async () => {
            opacity = await this.searchInput.evaluate((input) => getComputedStyle(input).opacity);
            return opacity;
          },
          { timeout: data.searchFieldWaitMs },
        )
        .toBe(data.texts.visibleOpacity)
        .catch(() => undefined);
      return opacity;
    });
  }

  /**
   * Шаги 5–6: вводит полный Email пользователя в поле поиска, нажимает Enter и ждёт результаты.
   */
  async submitUserSearch(): Promise<void> {
    await this.fill(this.searchInput, this.caseEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await test.step(`Дождаться результатов поиска [путь=${data.routes.search}]`, async () => {
      await this.page.waitForURL(data.routes.search, { timeout: unblock.pageTimeoutMs });
      await this.statusValue.waitFor({ timeout: unblock.pageTimeoutMs });
    });
  }

  /**
   * Шаги 7–8: открывает дропдаун "Status", выбирает "Active" и ждёт снятия блокировки на стенде.
   */
  async selectActiveStatus(): Promise<void> {
    await this.click(this.statusDropdown);
    const response = this.waitForResponse(
      this.page,
      (r) => data.api.unlock.test(r.url()) && r.request().method() === 'PUT',
    );
    await this.click(this.activeStatusItem);
    await response;
  }

  /**
   * Сценарий AA-900026-001: администратор меняет "Status" заблокированного пользователя на "Active"
   * через поиск по полному Email; вход пользователя создаёт сессию; по решению заказчика 07.12.2026
   * 13.2 проверяет поведение стенда — страницу выбора портала с блоком TECHNICIAN.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminUnblockStatus({
    adminUnblockStatusPage: login,
    expectedResult,
  }: AdminUnblockStatusFixtures): Promise<void> {
    // Стартовая страница — "LOG IN TO EZ LYNK".
    await login.openLoginPage();
    await login.checkTextContains(
      login.pageHeader,
      unblock.texts.loginHeader,
      data.expected.loginForm,
    );
    await login.checkVisibility(
      [login.loginEmailInput, login.loginPasswordInput, login.logInButton],
      data.expected.loginForm,
    );

    // Шаги 1–3: вход администратора.
    await login.submitAdminLogin();
    await login.checkUrl(login.page, data.routes.firmware, {}, data.expected.firmware);
    await login.checkText(login.topBarTitle, data.texts.firmwareVersions, data.expected.firmware);

    // Шаг 4: нажать лупу.
    await login.click(login.searchIcon);
    await login.checkVisibility(login.searchInput, data.expected.searchField);
    await login.checkEqual(
      await login.readSearchInputOpacity(),
      data.texts.visibleOpacity,
      'Прозрачность поля поиска (CSS opacity)',
      data.expected.searchField,
    );

    // Шаги 5–6: ввести полный Email и нажать Enter.
    await login.submitUserSearch();
    await login.checkText(
      login.searchHeader,
      login.expectedSearchHeader,
      data.expected.searchHeader,
    );
    await login.checkVisibility(login.statusDropdown, data.expected.statusBlocked);
    await login.checkText(login.statusValue, unblock.texts.blocked, data.expected.statusBlocked);

    // Шаги 7–8: открыть дропдаун "Status" и выбрать "Active".
    await login.selectActiveStatus();
    await login.checkText(login.statusValue, unblock.texts.active, data.expected.statusActive);
    await login.checkPattern(
      await login.readAdminStatus(),
      unblock.texts.active,
      'Статус пользователя при повторном открытии поиска',
      data.expected.statusActive,
    );

    // Шаги 9–10: выйти из аккаунта администратора и открыть страницу входа.
    await login.logOutThroughUserMenu();
    await login.openLoginPage();

    // Шаги 11–13: войти логином пользователя.
    await login.fill(login.loginEmailInput, login.caseEmail, { sensitive: true });
    await login.fill(login.loginPasswordInput, unblock.credentials.password, { sensitive: true });
    await login.submitRelogin();
    await login.checkEqual(
      await login.readSessionActive(),
      true,
      'Аутентифицированная сессия логина кейса',
      data.expected.session,
    );
    // 13.2 — поведение стенда по решению заказчика 07.12.2026: выбор портала с блоком TECHNICIAN.
    await login.checkUrl(login.page, data.routes.onboarding, {}, expectedResult);
    await login.checkVisibility(login.technicianAccessNowButton, expectedResult);
  }

  /**
   * Находит кнопку "Log out" страницы выбора портала.
   * @returns Локатор кнопки.
   */
  get onboardingLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: unblock.texts.logOut });
  }

  /**
   * Cleanup: со страницы выбора портала выходит кнопкой "Log out", затем общая уборка (выход через
   * меню пользователя, письма о блокировке и подтверждения).
   */
  override async cleanUpUnblockCase(): Promise<void> {
    try {
      if (await this.onboardingLogOutButton.isVisible()) {
        await this.waitForClickDelay();
        await this.click(this.onboardingLogOutButton);
        await this.loginEmailInput.waitFor({ timeout: unblock.pageTimeoutMs });
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход со страницы выбора портала не выполнен: ${String(error)}`,
      });
    }
    await super.cleanUpUnblockCase();
  }
}

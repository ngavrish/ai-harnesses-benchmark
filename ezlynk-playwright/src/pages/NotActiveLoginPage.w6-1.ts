import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { LOGIN_UNBLOCK as unblock } from '../testdata/loginUnblock.w6.js';
import { NOT_ACTIVE_LOGIN as data } from '../testdata/notActiveLogin.w6-1.js';
import { LoginUnblockPage } from './LoginUnblockPage.w6.js';

type NotActiveLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/notActiveLoginFixtures.w6.js').test>[2]
>[0];

/**
 * Страница входа, портал администратора и портал техника кейса AA-900027-001 в одном браузере теста.
 * Preconditions: подтверждённый техник выбрал портал техника ("Access now" в TECHNICIAN), заполнил форму
 * "Fill in to complete the registration" и вышел. Администратор в том же браузере переводит его в
 * "Not active", вход пользователя отклоняется окном "LOGIN NOT ACTIVE", затем администратор возвращает
 * "Active", и пользователь входит снова. Cleanup возвращает "Active" в отдельном профиле, если тест
 * остановился раньше.
 */
export class NotActiveLoginPage extends LoginUnblockPage {
  /** Пользователь кейса оставлен в статусе "Not active" (Cleanup возвращает "Active"). */
  statusChanged = false;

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
   * Находит открывающий элемент дропдауна "Status" на странице теста.
   * @returns Локатор дропдауна.
   */
  get statusDropdown(): Locator {
    return this.findStatusDropdown(this.page).locator('app-dropdown-match');
  }

  /**
   * Находит текущее значение дропдауна "Status".
   * @returns Локатор значения.
   */
  get statusValue(): Locator {
    return this.statusDropdown.locator('.content');
  }

  /**
   * Строит ожидаемый заголовок результатов поиска по фактическому Email пользователя.
   * @returns "Search result for “<Email>”".
   */
  get expectedSearchHeader(): string {
    return `${data.texts.searchHeaderPrefix}${this.caseEmail}${data.texts.searchHeaderSuffix}`;
  }

  /**
   * Находит содержимое модального окна "LOGIN NOT ACTIVE" (хост app-info-modal стенд считает скрытым).
   * @returns Локатор содержимого окна.
   */
  get notActiveModal(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит кнопку OK окна "LOGIN NOT ACTIVE".
   * @returns Локатор кнопки.
   */
  get notActiveModalOkButton(): Locator {
    return this.notActiveModal.locator('app-button').filter({ hasText: data.texts.ok });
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
   * Находит дропдаун "Status" карточки пользователя на странице админки.
   * @param page Страница админки.
   * @returns Локатор дропдауна.
   */
  findStatusDropdown(page: Page): Locator {
    return page
      .locator('.global-search-list__info-item')
      .filter({
        has: page.locator('.global-search-list__info-label', {
          hasText: unblock.texts.statusLabel,
        }),
      })
      .locator('app-admin-company-status-dropdown');
  }

  /**
   * Находит пункт открытого дропдауна "Status" по точному тексту.
   * @param page Страница админки.
   * @param option Текст пункта ("Active" или "Not active").
   * @returns Локатор пункта.
   */
  findStatusOption(page: Page, option: string): Locator {
    return this.findStatusDropdown(page)
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${option}\\s*$`) });
  }

  /**
   * Preconditions: подтверждённый техник кейса выбрал портал техника в браузере теста, заполнил форму
   * регистрации техника и вышел через меню пользователя.
   */
  async prepareNotActiveCase(): Promise<void> {
    this.caseEmail = await this.selectCaseEmail();
    await this.submitLogin(this.caseEmail);
    await this.openTechnicianPortal();
    if (!(await this.hasTechnicianAccount())) {
      await this.createTechnicianAccount(this.caseEmail);
      await this.openTechnicianPortal();
    }
    await this.logOutThroughUserMenu();
  }

  /**
   * Шаги 1–3 и 15–17: вводит Email и пароль администратора, нажимает "Log in" и ждёт портал администратора.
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

  /** Шаги 5–6 и 19–20: вводит полный Email пользователя в поле поиска, нажимает Enter и ждёт результаты. */
  async submitUserSearch(): Promise<void> {
    await this.fill(this.searchInput, this.caseEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await test.step(`Дождаться результатов поиска [путь=${data.routes.search}]`, async () => {
      await this.page.waitForURL(data.routes.search, { timeout: unblock.pageTimeoutMs });
      await this.statusValue.waitFor({ timeout: unblock.pageTimeoutMs });
    });
  }

  /** Шаги 15–20: вход администратора, нажатие на лупу и поиск пользователя по полному Email. */
  async openUserSearchAsAdmin(): Promise<void> {
    await this.submitAdminLogin();
    await this.click(this.searchIcon);
    await this.readSearchInputOpacity();
    await this.submitUserSearch();
  }

  /** Шаги 10–12 и 24–26: открывает "LOG IN TO EZ LYNK" и вводит Email и пароль пользователя кейса. */
  async fillUserCredentials(): Promise<void> {
    await this.openLoginPage();
    await this.fill(this.loginEmailInput, this.caseEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, unblock.credentials.password, { sensitive: true });
  }

  /**
   * Проверяет, что ответ — сохранение статуса PUT /api/admin/user/<id>/disabled с нужным значением.
   * @param response Ответ браузера.
   * @param disabled true для "Not active", false для "Active".
   * @returns true для запроса сохранения статуса.
   */
  isStatusSave(response: Response, disabled: boolean): boolean {
    const request = response.request();
    if (request.method() !== 'PUT') return false;
    if (!data.api.statusSave.test(new URL(response.url()).pathname)) return false;
    return (request.postDataJSON() as { value?: boolean } | null)?.value === disabled;
  }

  /**
   * Шаги 7–8 и 21–22: открывает дропдаун "Status", выбирает пункт и ждёт сохранения статуса.
   * @param page Страница админки.
   * @param option Текст пункта ("Active" или "Not active").
   * @returns Ответ сохранения статуса.
   */
  async selectStatus(page: Page, option: string): Promise<Response> {
    const disabled = option === data.texts.notActive;
    await this.click(this.findStatusDropdown(page).locator('app-dropdown-match'));
    const saved = this.waitForResponse(page, (r) => this.isStatusSave(r, disabled));
    await this.click(this.findStatusOption(page, option));
    return saved;
  }

  /**
   * Шаг 13: нажимает "Log in" после задержки app-button и ждёт ответ приложению на вход.
   * @returns Ответ POST /api/account/login, отправленного формой.
   */
  async submitNotActiveLogin(): Promise<Response> {
    await this.waitForClickDelay();
    const response = this.waitForLoginResponse();
    await this.click(this.logInButton);
    return response;
  }

  /** Шаг 14: нажимает OK окна "LOGIN NOT ACTIVE" после задержки app-button и ждёт закрытия окна. */
  async closeNotActiveModal(): Promise<void> {
    await this.waitFor(this.notActiveModalOkButton);
    await test.step(`Дождаться задержки кнопки окна [мс=${unblock.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (until) => performance.now() >= until,
        shownAt + unblock.buttonClickDelayMs,
      );
    });
    await this.click(this.notActiveModalOkButton);
    await this.waitFor(this.notActiveModal, 'hidden');
  }

  /**
   * Читает видимый текст страницы.
   * @returns Текст страницы.
   */
  readPageText(): Promise<string> {
    return test.step(`Прочитать текст страницы [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.locator('body').innerText());
  }

  /**
   * Cleanup: если тест оставил пользователя "Not active", возвращает "Active" в отдельном профиле
   * администратора; затем выходит из аккаунта пользователя (со страницы выбора портала или через меню)
   * и удаляет письма подтверждения.
   * @param browser Браузер для отдельного профиля администратора.
   */
  async cleanUpNotActiveCase(browser: Browser): Promise<void> {
    try {
      if (this.statusChanged && this.caseEmail) await this.restoreActiveStatus(browser);
    } finally {
      await this.logOutFromOnboarding();
      await this.cleanUpUnblockCase();
    }
  }

  /** Cleanup: со страницы выбора портала выходит кнопкой "Log out", если она показана. */
  async logOutFromOnboarding(): Promise<void> {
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
  }

  /**
   * Возвращает пользователю статус "Active" в отдельном профиле администратора.
   * @param browser Браузер для отдельного профиля администратора.
   */
  async restoreActiveStatus(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    try {
      const admin = await context.newPage();
      await test.step(`Выбрать статус пользователя в профиле администратора [статус=${data.texts.active}, путь=${unblock.routes.adminSearch}]`, async () => {
        await admin.goto(new URL(unblock.routes.login, unblock.credentials.baseUrl).href, {
          timeout: unblock.pageTimeoutMs,
        });
        await this.fill(this.findLoginEmailInput(admin), unblock.admin.email, { sensitive: true });
        await this.fill(this.findLoginPasswordInput(admin), unblock.admin.password, {
          sensitive: true,
        });
        await admin.waitForFunction((ms) => performance.now() >= ms, unblock.buttonClickDelayMs);
        await this.click(this.findLogInButton(admin));
        await admin.waitForURL(data.routes.firmware, { timeout: unblock.pageTimeoutMs });
        const searchUrl = new URL(unblock.routes.adminSearch, unblock.credentials.baseUrl);
        searchUrl.searchParams.set('query', this.caseEmail);
        await admin.goto(searchUrl.href, { timeout: unblock.pageTimeoutMs });
        const status = this.findStatusDropdown(admin).locator('.content');
        await status.waitFor({ timeout: unblock.pageTimeoutMs });
        if (data.texts.notActiveStatus.test(await status.innerText())) {
          await this.selectStatus(admin, data.texts.active);
        }
      });
      this.statusChanged = false;
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Статус "Active" не возвращён: ${String(error)}`,
      });
    } finally {
      await context.close();
    }
  }

  /**
   * Сценарий AA-900027-001: "Not active" блокирует вход пользователя окном "LOGIN NOT ACTIVE"; после
   * возврата "Active" администратором вход создаёт сессию; по решению заказчика 07.12.2026 27.2 проверяет
   * поведение стенда — страницу выбора портала с блоком TECHNICIAN.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNotActiveLogin({
    notActiveLoginPage: login,
    expectedResult,
  }: NotActiveLoginFixtures): Promise<void> {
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
    await login.checkVisibility(login.statusDropdown, data.expected.statusActive);
    await login.checkText(login.statusValue, data.texts.activeStatus, data.expected.statusActive);

    // Шаги 7–8: открыть дропдаун "Status" и выбрать "Not active".
    login.statusChanged = true;
    const deactivated = await login.selectStatus(login.page, data.texts.notActive);
    await login.checkEqual(
      deactivated.ok(),
      true,
      'Сохранение статуса "Not active"',
      data.expected.statusNotActive,
    );
    await login.checkText(
      login.statusValue,
      data.texts.notActiveStatus,
      data.expected.statusNotActive,
    );

    // Шаги 9–13: администратор выходит, пользователь пытается войти.
    await login.logOutThroughUserMenu();
    await login.fillUserCredentials();
    const rejected = await login.submitNotActiveLogin();
    await login.checkEqual(
      await login.readSessionActive(rejected),
      false,
      'Аутентифицированная сессия деактивированного пользователя',
      data.expected.noSession,
    );
    await login.checkUrl(login.page, data.routes.login, {}, data.expected.noSession);
    await login.checkVisibility(login.notActiveModal, data.expected.modal);
    await login.checkTextContains(
      login.notActiveModal,
      data.texts.notActiveModal,
      data.expected.modal,
    );

    // Шаг 14: закрыть окно "LOGIN NOT ACTIVE".
    await login.closeNotActiveModal();
    await login.checkUrl(login.page, data.routes.login, {}, data.expected.noReactivation);
    await login.checkPatternAbsent(
      await login.readPageText(),
      data.reactivation,
      'Текст страницы входа',
      data.expected.noReactivation,
    );

    // Шаги 15–20: администратор снова входит и находит пользователя.
    await login.openUserSearchAsAdmin();
    await login.checkText(
      login.searchHeader,
      login.expectedSearchHeader,
      data.expected.searchNotActive,
    );
    await login.checkText(
      login.statusValue,
      data.texts.notActiveStatus,
      data.expected.searchNotActive,
    );

    // Шаги 21–22: выбрать "Active".
    const activated = await login.selectStatus(login.page, data.texts.active);
    await login.checkEqual(
      activated.ok(),
      true,
      'Сохранение статуса "Active" администратором',
      data.expected.statusRestored,
    );
    await login.checkText(login.statusValue, data.texts.activeStatus, data.expected.statusRestored);
    login.statusChanged = false;

    // Шаги 23–27: администратор выходит, пользователь входит.
    await login.logOutThroughUserMenu();
    await login.fillUserCredentials();
    const signedIn = await login.submitRelogin();
    await login.checkEqual(
      await login.readSessionActive(signedIn),
      true,
      'Аутентифицированная сессия пользователя',
      data.expected.session,
    );
    // 27.2 — поведение стенда по решению заказчика 07.12.2026: выбор портала с блоком TECHNICIAN.
    await login.checkUrl(login.page, data.routes.onboarding, {}, expectedResult);
    await login.checkVisibility(login.technicianAccessNowButton, expectedResult);
  }
}

import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import {
  GUEST_TECHNICIAN_ACTIVATION_TIP as data,
  type ActivationTipCloseMode,
} from '../testdata/guestTechnicianActivationTip.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w6.js';

type GuestTechnicianActivationTipFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianActivationTipFixtures.w6.js').test>[2]
>[0];

/**
 * Страница входа и портал гостевого техника кейса AA-900088-001.
 * Preconditions в другом профиле браузера (отдельный контекст) регистрируют и подтверждают логин кейса,
 * нажимают "Access now" в TECHNICIAN (создаётся гостевой аккаунт техника), закрывают подсказку 9dot
 * "Got it!" (на стенде она показывается раньше тултипа активации) и выходят; тестовая страница —
 * профиль без истории авторизации на "LOG IN TO EZ LYNK". Сценарий входит, выбирает портал техника,
 * проверяет тултип активации и закрывает его крестиком или "Enter information"; Cleanup закрывает
 * регистрационную форму без отправки, выходит из аккаунта и удаляет письма подтверждения.
 */
export class GuestTechnicianActivationTipPage extends GuestTechnicianRegistrationPage {
  private registrar?: GuestTechnicianActivationTipPage;
  private registrarContext?: BrowserContext;

  /**
   * Связывает страницу кейса с браузером, адресом стенда и способом закрытия тултипа.
   * @param page Страница теста.
   * @param webBaseUrl Адрес стенда (WEB_BASE_URL).
   * @param mode Способ закрытия тултипа (запуск кейса).
   */
  constructor(
    page: Page,
    private readonly webBaseUrl: string,
    readonly mode: ActivationTipCloseMode,
  ) {
    super(page, webBaseUrl);
  }

  /**
   * Находит видимую ссылку Customers боковой панели: первой в DOM может идти скрытая ссылка старой панели.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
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
   * Находит тултип подсказки переключения порталов (9dot).
   * @returns Локатор тултипа.
   */
  get switchModeTip(): Locator {
    return this.page.locator('app-switch-portal app-switch-portal-tip app-hint-popover');
  }

  /**
   * Находит кнопку "Got it!" подсказки переключения порталов.
   * @returns Локатор кнопки.
   */
  get switchModeTipGotItButton(): Locator {
    return this.switchModeTip.locator('app-button').filter({ hasText: data.texts.gotIt });
  }

  /**
   * Находит тултип подсказки активации гостевого техника.
   * @returns Локатор тултипа.
   */
  get activationTip(): Locator {
    return this.page.locator('app-inactive-account-tip app-hint-popover');
  }

  /**
   * Находит текст тултипа подсказки активации.
   * @returns Локатор текста.
   */
  get activationTipText(): Locator {
    return this.activationTip.locator('.hint-content__text');
  }

  /**
   * Находит кнопку с иконкой крестика тултипа активации.
   * @returns Локатор кнопки.
   */
  get activationTipCloseButton(): Locator {
    return this.activationTip.locator('img.hint-content__close-btn');
  }

  /**
   * Находит кнопку "Enter information" тултипа активации.
   * @returns Локатор кнопки.
   */
  get enterInformationButton(): Locator {
    return this.activationTip
      .locator('app-button')
      .filter({ hasText: data.texts.enterInformation });
  }

  /**
   * Находит кнопку "My Technician Account" левого бокового меню.
   * @returns Локатор кнопки.
   */
  get myTechnicianAccountItem(): Locator {
    return this.page
      .locator('a.sidebar-item:visible')
      .filter({ hasText: data.texts.myTechnicianAccount })
      .first();
  }

  /**
   * Находит плейсхолдер аватарки кнопки "My Technician Account".
   * @returns Локатор плейсхолдера.
   */
  get myTechnicianAccountAvatarPlaceholder(): Locator {
    return this.myTechnicianAccountItem.locator('app-avatar .placeholder');
  }

  /**
   * Находит заголовок страницы "Fill in to complete the registration".
   * @returns Локатор заголовка.
   */
  get registrationHeader(): Locator {
    return this.page
      .locator('.public-content__header-text')
      .filter({ hasText: data.texts.registrationHeader });
  }

  /**
   * Находит кнопку "Cancel" регистрационной формы.
   * @returns Локатор кнопки.
   */
  get registrationCancelButton(): Locator {
    return this.registrationForm.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Перебирает адреса кейса (способ, повтор, -N) и оставляет авторизованным первый пригодный:
   * подтверждённый без аккаунта техника (свободный регистрируется, неподтверждённый подтверждается по письму).
   * @returns Email кейса, под которым выполнен вход.
   */
  override async selectCaseEmail(): Promise<string> {
    const info = test.info();
    const repeat = info.repeatEachIndex + info.retry * 100;
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(this.mode, repeat, attempt);
      this.email = email;
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.unconfirmed) {
        await this.confirmEmail(email);
        code = await this.submitLogin(email);
      }
      const skipReason =
        code !== data.loginCodes.ok
          ? `код входа ${code}`
          : (await this.readAccountRoles()).includes(data.roles.technician)
            ? 'уже есть подтверждённый аккаунт техника'
            : '';
      if (!skipReason) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес кейса №${attempt} пропущен: ${skipReason}`,
      });
    }
    throw new Error(`Нет пригодного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Ждёт задержку app-button после отрисовки: клик раньше 300 мс после появления кнопки теряется.
   */
  async waitForRenderDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Подготовка в другом профиле браузера: подтверждённый логин кейса нажимает "Access now" в TECHNICIAN
   * (создаётся гостевой аккаунт техника), закрывает подсказку 9dot "Got it!" и выходит из аккаунта.
   */
  async prepareGuestTechnician(): Promise<void> {
    this.email = await this.selectCaseEmail();
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding))
      await this.openTechnicianPortal();
    await this.checkAccountRole(data.roles.guest);
    await this.switchModeTip.or(this.activationTip).first().waitFor({
      timeout: data.pageLoadTimeoutMs,
    });
    if (await this.switchModeTip.isVisible()) {
      // Подсказка 9dot у нового логина показывается раньше тултипа активации и скрывается для пользователя.
      await this.waitForRenderDelay();
      const hideResponse = this.waitForResponse(this.page, (r: Response) =>
        this.isRequest(r, data.hideSwitchTipRequest),
      );
      await this.click(this.switchModeTipGotItButton);
      await this.checkEqual(
        (await hideResponse).ok(),
        true,
        `Успешность ${data.hideSwitchTipRequest.method} ${data.hideSwitchTipRequest.path}`,
      );
    }
    await this.logOut();
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN после загрузки пользователя и дожидается портала.
   */
  async openTechnicianPortal(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await this.waitForPortal();
  }

  /**
   * Дожидается портала после выбора: после "Access now" стенд перезагружает "/" и только потом
   * открывает путь /wp/, отличный от выбора портала.
   */
  async waitForPortal(): Promise<void> {
    await test.step(`Дождаться портала [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith(data.routes.portal) &&
          !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
      await this.userMenuHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOut(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await this.waitForRoute(data.routes.login);
  }

  /**
   * Открывает страницу стенда; если навигацию прервал переход самого приложения (net::ERR_ABORTED,
   * например редирект после подтверждения логина или выхода), открывает страницу повторно.
   * @param path Путь страницы.
   */
  override async openRoute(path: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await super.openRoute(path);
        return;
      } catch (error) {
        if (attempt >= data.navigationAttempts || !String(error).includes('ERR_ABORTED'))
          throw error;
        test.info().annotations.push({
          type: 'prep',
          description: `Навигация на ${path} прервана стендом (попытка ${attempt}), повтор`,
        });
      }
    }
  }

  /**
   * Preconditions: в отдельном контексте браузера готовит гостевого техника и выходит; тестовая страница
   * (профиль без истории авторизации) открывает "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    const browser: Browser | null = this.page.context().browser();
    if (!browser) throw new Error('Preconditions: нет браузера для второго профиля');
    this.registrarContext = await browser.newContext();
    this.registrar = new GuestTechnicianActivationTipPage(
      await this.registrarContext.newPage(),
      this.webBaseUrl,
      this.mode,
    );
    await this.registrar.prepareGuestTechnician();
    this.email = this.registrar.email;
    await this.registrarContext.close();
    this.registrarContext = undefined;
    await this.openRoute(data.routes.login);
    await this.loginEmailInput.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Проверяет, что тултип указывает на кнопку: тултип справа от кнопки, его верх — в пределах высоты кнопки.
   * @param tip Локатор тултипа.
   * @param item Локатор кнопки бокового меню.
   * @param expectedResult Текст ожидаемого результата для шага проверки.
   */
  checkTipBesideItem(tip: Locator, item: Locator, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить положение тултипа у кнопки [тултип=${tip}, кнопка=${item}, зазор_px=${data.tipGapPx}]`,
      async () => {
        const tipBox = await tip.boundingBox();
        const itemBox = await item.boundingBox();
        if (!tipBox || !itemBox) throw new Error('Тултип или кнопка бокового меню не отрисованы');
        const itemRight = itemBox.x + itemBox.width;
        expect(tipBox.x, 'Левый край тултипа правее кнопки').toBeGreaterThanOrEqual(itemRight - 1);
        expect(tipBox.x - itemRight, 'Зазор между кнопкой и тултипом').toBeLessThanOrEqual(
          data.tipGapPx,
        );
        expect(tipBox.y, 'Верх тултипа не выше кнопки').toBeGreaterThanOrEqual(itemBox.y - 1);
        expect(tipBox.y, 'Верх тултипа выше низа кнопки').toBeLessThan(itemBox.y + itemBox.height);
      },
      expectedResult,
    );
  }

  /**
   * Шаги 1–4 обоих запусков: вход, выбор портала техника, проверка тултипа активации (3.1, 4.1–4.3).
   */
  async checkActivationTipShown(): Promise<void> {
    // Шаги 1–2: ввести Email и пароль на странице "LOG IN TO EZ LYNK".
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.email);
    // Шаг 3: нажать "Log in".
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await this.waitForRoute(data.routes.onboarding);
    await this.checkUrl(this.page, data.onboardingUrl, {}, data.expected.portalChooser);
    await this.checkTitle(
      this.page,
      data.texts.selectPortalTitle,
      'Заголовок страницы выбора портала',
      data.expected.portalChooser,
    );
    await this.checkVisibility(this.technicianAccessNowButton, data.expected.portalChooser);
    // Шаг 4: нажать "Access now" в блоке TECHNICIAN.
    await this.openTechnicianPortal();
    await this.checkUrl(this.page, data.customersUrl, {}, data.expected.guestPortal);
    await this.checkVisibility(this.customersLink, data.expected.guestPortal);
    await this.checkAccountRole(data.roles.guest, {}, data.expected.guestPortal);
    await this.checkAccountRole(data.roles.technician, { not: true }, data.expected.guestPortal);
    await this.checkVisibility(this.activationTip, data.expected.tipShown);
    await this.checkText(this.activationTipText, data.texts.tip, data.expected.tipShown);
    await this.checkVisibility(
      [this.myTechnicianAccountItem, this.myTechnicianAccountAvatarPlaceholder],
      data.expected.tipPointsToAccount,
    );
    await this.checkClass(this.activationTip, data.tipArrowClass, data.expected.tipPointsToAccount);
    await this.checkTipBesideItem(
      this.activationTip,
      this.myTechnicianAccountItem,
      data.expected.tipPointsToAccount,
    );
  }

  /**
   * Cleanup: закрывает регистрационную форму без отправки ("Cancel"), выходит из аккаунта, закрывает второй
   * профиль и удаляет письма подтверждения. Сбой уборки не скрывает ошибку теста и пишется в аннотации.
   */
  async cleanUpCase(): Promise<void> {
    try {
      if (await this.registrationCancelButton.isVisible()) {
        await this.click(this.registrationCancelButton);
        await this.waitForPortal();
      }
      if (await this.userMenuHeader.isVisible()) await this.logOut();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Форма не закрыта или выход не выполнен: ${String(error)}`,
      });
    }
    await this.registrarContext?.close();
    await this.registrar?.cleanCase();
  }

  /**
   * Сценарий AA-900088-001, запуск "крестик": тултип активации гостевого техника закрывается крестиком.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTipClosedByCross({
    activationTipCrossPage: tipPage,
    expectedResult,
  }: GuestTechnicianActivationTipFixtures): Promise<void> {
    await tipPage.checkActivationTipShown();
    // Шаг 5: нажать кнопку с иконкой крестика в тултипе.
    await tipPage.click(tipPage.activationTipCloseButton);
    await tipPage.checkElementCount(tipPage.activationTip, 0, expectedResult);
  }

  /**
   * Сценарий AA-900088-001, запуск "Enter information": тултип закрывается и открывается
   * "Fill in to complete the registration".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTipOpensRegistration({
    activationTipEnterPage: tipPage,
    expectedResult,
  }: GuestTechnicianActivationTipFixtures): Promise<void> {
    await tipPage.checkActivationTipShown();
    // Шаг 6: нажать "Enter information" в тултипе.
    await tipPage.waitForRenderDelay();
    await tipPage.click(tipPage.enterInformationButton);
    await tipPage.waitForRoute(data.routes.technicianCreate);
    await tipPage.checkElementCount(
      tipPage.activationTip,
      0,
      data.expected.tipClosedByEnterInformation,
    );
    await tipPage.checkUrl(
      tipPage.page,
      data.technicianCreateUrl,
      {},
      data.expected.tipClosedByEnterInformation,
    );
    await tipPage.checkVisibility(
      tipPage.registrationForm,
      data.expected.tipClosedByEnterInformation,
    );
    await tipPage.checkText(
      tipPage.registrationHeader,
      data.texts.registrationHeader,
      expectedResult,
    );
  }
}

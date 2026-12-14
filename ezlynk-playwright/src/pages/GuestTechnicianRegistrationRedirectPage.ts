import { test, type Browser, type Locator } from '@playwright/test';
import { GUEST_TECHNICIAN_REGISTRATION_REDIRECT as data } from '../testdata/guestTechnicianRegistrationRedirect.js';
import { expect } from '../ui/failureEvidence.js';
import { NewUserPortalChooserPage } from './NewUserPortalChooserPage.js';
import { TechnicianPortalChooserPage } from './TechnicianPortalChooserPage.js';

type GuestTechnicianRegistrationRedirectFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianRegistrationRedirectFixtures.js').test>[2]
>[0];

/**
 * Портал гостевого техника кейса AA-900058-001. Preconditions регистрируют и подтверждают новый логин
 * в отдельном контексте браузера, входят им и нажимают "Access now" в блоке TECHNICIAN (создаётся
 * гостевой аккаунт техника, открывается "Customers"). Сценарий проверяет, что действия, доступные только
 * зарегистрированному технику, открывают страницу "Fill in to complete the registration".
 */
export class GuestTechnicianRegistrationRedirectPage extends NewUserPortalChooserPage {
  /** Строит адрес кейса (+aa900058-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор body во время загрузки.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она закрывает кнопки в шапке.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит иконку токенов в верхнем меню.
   * @returns Локатор иконки с балансом.
   */
  get tokenIcon(): Locator {
    return this.page.locator('app-user-profile-tokens .header');
  }

  /**
   * Находит опцию "Refill balance" меню токенов.
   * @returns Локатор опции.
   */
  get refillBalanceOption(): Locator {
    return this.page
      .locator('app-user-profile-tokens .menu a')
      .filter({ hasText: data.texts.refillBalance });
  }

  /**
   * Находит заголовок страницы "Fill in to complete the registration".
   * @returns Локатор заголовка публичной страницы.
   */
  get registrationHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит кнопку "Cancel" регистрационной формы.
   * @returns Локатор кнопки.
   */
  get registrationCancelButton(): Locator {
    return this.registrationForm.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Находит кнопку "Open ECU Editor" страницы "ECU Profiles".
   * @returns Локатор кнопки.
   */
  get openEcuEditorButton(): Locator {
    return this.page.locator('app-button.ecu-editor-button');
  }

  /**
   * Находит кнопку "New" страницы "ECU Profiles".
   * @returns Локатор кнопки.
   */
  get newProfileButton(): Locator {
    return this.page
      .locator('app-button-icon.filters-bar__button')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.newProfile}\\s*$`) });
  }

  /**
   * Находит загруженные строки таблицы Cal ID.
   * @returns Локатор строк папок Cal ID.
   */
  get calIdRows(): Locator {
    return this.page.locator('app-table-body-row[test-id^="cal_id_"]');
  }

  /**
   * Находит строку Cal ID кейса по названию папки.
   * @returns Локатор строки.
   */
  get calIdRow(): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid-name', { hasText: new RegExp(`^\\s*${data.calId}\\s*$`) }),
    });
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addEcuProfileButton(): Locator {
    return this.calIdRow.locator('app-button.profiles-create-button');
  }

  /**
   * Находит кнопку 3dot в строке Cal ID кейса.
   * @returns Локатор иконки меню.
   */
  get calIdMenuButton(): Locator {
    return this.calIdRow.locator('app-calid-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "View demo" меню 3dot строки Cal ID.
   * @returns Локатор опции.
   */
  get viewDemoOption(): Locator {
    return this.calIdRow.locator('app-context-menu-item').filter({ hasText: data.texts.viewDemo });
  }

  /**
   * Находит кнопку "Add configuration" страницы "Configurations".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__button-add');
  }

  /**
   * Находит кнопку "Add lynk" страницы "Auto Lynk".
   * @returns Локатор кнопки.
   */
  get addLynkButton(): Locator {
    return this.page.locator('app-button-icon.add-lynk-button');
  }

  /**
   * Находит кнопку "New share" страницы "Sharing To Techs".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page.locator('app-button-icon.new-share-button-icon');
  }

  /**
   * Находит кнопку "Invite employee" страницы сотрудников.
   * @returns Локатор кнопки.
   */
  get inviteEmployeeButton(): Locator {
    return this.page.locator('app-button-icon.button-invite');
  }

  /**
   * Находит кнопку группы "Settings" боковой панели.
   * @returns Локатор кнопки.
   */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: data.texts.settings });
  }

  /**
   * Находит видимую ссылку боковой панели портала (у панели есть скрытые копии ссылок).
   * @param route Адрес страницы в href ссылки.
   * @returns Локатор ссылки.
   */
  getSidebarLink(route: string): Locator {
    return this.page.locator(`a[href="${route}"]:visible`);
  }

  /**
   * Находит ссылку подменю "Settings" по названию.
   * @param name Название пункта подменю.
   * @returns Локатор ссылки.
   */
  getSettingsLink(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  /**
   * Preconditions: регистрирует и подтверждает логин кейса в отдельном контексте, входит им,
   * нажимает "Access now" в блоке TECHNICIAN и дожидается страницы "Customers" гостевого техника.
   * @param browser Браузер для отдельного контекста регистрации.
   */
  async prepareGuestTechnician(browser: Browser): Promise<void> {
    await this.prepareFirstLogin(browser);
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.email);
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await this.waitForRoute('/wp/onboarding');
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getAccessNowButton('technician'));
    // После клика стенд перезагружает приложение через "/" и только потом открывает "Customers".
    await this.waitForRoute(data.routes.customers);
    await this.waitForPortal(data.routes.customers);
    await this.checkAccountRole(data.roles.guest);
    if (await this.switchAppsHintButton.isVisible()) {
      await this.click(this.switchAppsHintButton);
      await this.waitFor(this.switchAppsHintButton, 'hidden');
    }
  }

  /**
   * Дожидается загрузки страницы портала: видимая ссылка боковой панели и конец глобальной загрузки.
   * @param route Адрес ссылки боковой панели, по которой видно, что портал отрисован.
   */
  async waitForPortal(route: string): Promise<void> {
    await test.step(`Дождаться загрузки портала [ссылка=${route}]`, async () => {
      await this.getSidebarLink(route).waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Нажимает кнопку портала после задержки app-button: клик раньше 300 мс после появления кнопки теряется.
   * @param button Кнопка или пункт меню.
   */
  async clickAfterRender(button: Locator): Promise<void> {
    await button.waitFor({ timeout: data.pageLoadTimeoutMs });
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      const since = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: since,
        ms: data.buttonClickDelayMs,
      });
    });
    await this.click(button);
  }

  /**
   * Открывает страницу портала по ссылке боковой панели.
   * @param route Адрес страницы.
   */
  async openSidebarPage(route: string): Promise<void> {
    await this.clickAfterRender(this.getSidebarLink(route));
    await this.waitForRoute(route);
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Открывает пункт подменю "Settings": группа раскрывается кликом, если она ещё свёрнута.
   * @param name Название пункта подменю.
   */
  async openSettingsLink(name: string): Promise<void> {
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.clickAfterRender(this.getSettingsLink(name));
  }

  /**
   * Возвращается на предыдущую страницу кнопкой браузера "Back" и дожидается её загрузки.
   * @param route Адрес страницы, на которую ведёт возврат.
   */
  async goBack(route: string): Promise<void> {
    await test.step(`Открыть предыдущую страницу кнопкой Back [ожидается=${route}]`, async () => {
      await this.page.goBack({ waitUntil: 'commit', timeout: data.pageLoadTimeoutMs });
    });
    await this.waitForRoute(route);
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Прокручивает таблицу Cal ID, пока не загрузится строка Cal ID кейса (строки подгружаются при прокрутке).
   */
  async scrollToCalIdRow(): Promise<void> {
    await this.calIdRows.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    while ((await this.calIdRow.count()) === 0) {
      const loaded = await this.calIdRows.count();
      await test.step(`Прокрутить список Cal ID [загружено=${loaded}, CalId=${data.calId}]`, async () => {
        await expect(async () => {
          await this.calIdRows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, data.scroll.stepPx);
          await expect(this.calIdRows).not.toHaveCount(loaded, { timeout: data.scroll.waitMs });
        }).toPass({ timeout: data.scroll.loadTimeoutMs });
      });
    }
  }

  /** Наводит указатель на строку Cal ID кейса, предварительно догрузив её прокруткой таблицы. */
  async hoverCalIdRow(): Promise<void> {
    await this.scrollToCalIdRow();
    await this.hover(this.calIdRow);
  }

  /**
   * Проверяет, что открылась страница "Fill in to complete the registration": адрес и заголовок.
   * @param expectedResult Пункт Expected results с номером.
   */
  async checkRegistrationPage(expectedResult: string): Promise<void> {
    await this.checkUrl(this.page, data.registrationUrl, {}, expectedResult);
    await this.checkText(this.registrationHeader, data.texts.registrationHeader, expectedResult);
  }

  /**
   * Cleanup: закрывает регистрационную форму кнопкой "Cancel" без отправки, выходит из аккаунта
   * через меню пользователя, закрывает контекст регистрации и удаляет письма подтверждения.
   * Гостевой аккаунт по кейсу не удаляется.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.registrationCancelButton.isVisible())) {
      await this.clickAfterRender(this.registrationCancelButton);
      await this.waitFor(this.registrationForm, 'detached');
    }
    if (!this.page.isClosed() && new URL(this.page.url()).pathname.startsWith('/wp/')) {
      const portal = new TechnicianPortalChooserPage(this.page, data.readEnv('WEB_BASE_URL'));
      if ((await portal.readAccountRoles().catch((): string[] => [])).includes(data.roles.guest))
        await test.step(`Открыть меню пользователя портала техника [адрес=${this.page.url()}]`, () =>
          portal.logOutThroughUserMenu());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900058-001: гостевой техник со страницы "Customers" выполняет действия
   * Refill balance, Open ECU Editor, New, Add ECU Profile, View demo, Add configuration, Add lynk,
   * New share, Invite employee и открывает Technician App Information — каждое открывает
   * страницу "Fill in to complete the registration" (2.1, 5.1, 7.1, 10.1, 14.1, 17.1, 20.1, 23.1, 26.1, 28.1).
   * @param fixtures Подготовленный портал гостевого техника и текст ожидаемого результата.
   */
  static async checkGuestActionsOpenRegistration({
    guestTechnicianRegistrationRedirectPage: portal,
    expectedResult,
  }: GuestTechnicianRegistrationRedirectFixtures): Promise<void> {
    const { routes, expected, texts } = data;
    // Шаги 1–3: иконка токенов, "Refill balance", Back.
    await portal.clickAfterRender(portal.tokenIcon);
    await portal.clickAfterRender(portal.refillBalanceOption);
    await portal.checkRegistrationPage(expected.refillBalance);
    await portal.goBack(routes.customers);
    // Шаги 4–6: "ECU Profiles", "Open ECU Editor", Back.
    await portal.openSidebarPage(routes.ecuProfiles);
    await portal.clickAfterRender(portal.openEcuEditorButton);
    await portal.checkRegistrationPage(expected.openEcuEditor);
    await portal.goBack(routes.ecuProfiles);
    // Шаги 7–8: "New", Back.
    await portal.clickAfterRender(portal.newProfileButton);
    await portal.checkRegistrationPage(expected.newProfile);
    await portal.goBack(routes.ecuProfiles);
    // Шаги 9–11: наведение на строку Cal ID, "Add ECU Profile", Back.
    await portal.hoverCalIdRow();
    await portal.clickAfterRender(portal.addEcuProfileButton);
    await portal.checkRegistrationPage(expected.addEcuProfile);
    await portal.goBack(routes.ecuProfiles);
    // Шаги 12–15: наведение на строку Cal ID, 3dot, "View demo", Back.
    await portal.hoverCalIdRow();
    await portal.clickAfterRender(portal.calIdMenuButton);
    await portal.clickAfterRender(portal.viewDemoOption);
    await portal.checkRegistrationPage(expected.viewDemo);
    await portal.goBack(routes.ecuProfiles);
    // Шаги 16–18: "Configurations", "Add configuration", Back.
    await portal.openSidebarPage(routes.configurations);
    await portal.clickAfterRender(portal.addConfigurationButton);
    await portal.checkRegistrationPage(expected.addConfiguration);
    await portal.goBack(routes.configurations);
    // Шаги 19–21: "Auto Lynk", "Add lynk", Back.
    await portal.openSidebarPage(routes.autoLynk);
    await portal.clickAfterRender(portal.addLynkButton);
    await portal.checkRegistrationPage(expected.addLynk);
    await portal.goBack(routes.autoLynk);
    // Шаги 22–24: "Sharing To Techs", "New share", Back.
    await portal.openSidebarPage(routes.sharing);
    await portal.clickAfterRender(portal.newShareButton);
    await portal.checkRegistrationPage(expected.newShare);
    await portal.goBack(routes.sharing);
    // Шаги 25–27: "Employees" (Settings → Manage Employees), "Invite employee", Back.
    await portal.openSettingsLink(texts.employees);
    await portal.waitForRoute(routes.employees);
    await portal.clickAfterRender(portal.inviteEmployeeButton);
    await portal.checkRegistrationPage(expected.inviteEmployee);
    await portal.goBack(routes.employees);
    // Шаг 28: "Technician App Information".
    await portal.openSettingsLink(texts.technicianAppInformation);
    await portal.checkUrl(portal.page, data.registrationUrl, {}, expected.technicianAppInformation);
    await portal.checkText(portal.registrationHeader, texts.registrationHeader, expectedResult);
  }
}

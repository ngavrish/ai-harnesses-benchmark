import { test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { NEW_USER_PORTAL_CHOOSER as data } from '../testdata/newUserPortalChooser.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type NewUserPortalChooserFixtures = Parameters<
  Parameters<typeof import('../testdata/newUserPortalChooserFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и страница выбора портала кейса AA-900050-001.
 * Preconditions регистрируют и подтверждают новый логин кейса в отдельном контексте браузера
 * ("Create a login", письмо "Confirm your EZ LYNK login" по IMAP, ссылка "Confirm login");
 * шаги входа выполняются в новом контексте, где этот пользователь не авторизовывался.
 */
export class NewUserPortalChooserPage extends GuestTechnicianRegistrationPage {
  /** Отдельный контекст браузера, в котором регистрируется и подтверждается логин кейса. */
  protected prepContext: BrowserContext | undefined;

  /** Регистрация логина кейса в отдельном контексте; хранит адресатов писем для Cleanup. */
  protected registrant: GuestTechnicianRegistrationPage | undefined;

  /**
   * Находит заголовок публичной страницы ("LOG IN TO EZ LYNK").
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит страницу выбора портала.
   * @returns Локатор компонента выбора портала.
   */
  get modeSelector(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит блок портала на странице выбора портала.
   * @param mode Класс блока: technician или fleetmanager.
   * @returns Локатор блока.
   */
  getModeBlock(mode: 'technician' | 'fleetmanager'): Locator {
    return this.modeSelector.locator(`.mode-content.mode-${mode}`);
  }

  /**
   * Находит заголовок блока портала.
   * @param mode Класс блока: technician или fleetmanager.
   * @returns Локатор заголовка блока.
   */
  getModeHeader(mode: 'technician' | 'fleetmanager'): Locator {
    return this.getModeBlock(mode).locator('.mode-info-header');
  }

  /**
   * Находит видимую кнопку "Access now" блока портала (вторая копия скрыта на широком экране).
   * @param mode Класс блока: technician или fleetmanager.
   * @returns Локатор кнопки.
   */
  getAccessNowButton(mode: 'technician' | 'fleetmanager'): Locator {
    return this.getModeBlock(mode)
      .locator('app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow });
  }

  /**
   * Находит кнопку "Log out" страницы выбора портала.
   * @returns Локатор кнопки.
   */
  get logOutButton(): Locator {
    return this.modeSelector.locator('app-button-icon').filter({ hasText: data.texts.logOut });
  }

  /**
   * Preconditions: в отдельном контексте браузера регистрирует и подтверждает свободный логин кейса,
   * затем в новом контексте теста открывает страницу "LOG IN TO EZ LYNK" без авторизации.
   * @param browser Браузер для отдельного контекста регистрации.
   */
  async prepareFirstLogin(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    this.prepContext = context;
    const registrant = this.createRegistrant(await context.newPage());
    this.registrant = registrant;
    this.email = await this.registerCaseEmail(registrant);
    await test.step(`Закрыть контекст регистрации [адрес=${this.email}]`, () => context.close());
    this.prepContext = undefined;
    await this.openRoute(data.routes.login);
    await this.checkText(this.pageHeader, data.texts.loginHeader);
  }

  /**
   * Создаёт страницу отдельного контекста, в которой выполняется подготовка логина кейса.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    return new GuestTechnicianRegistrationPage(page, data.readEnv('WEB_BASE_URL'));
  }

  /** Строит адрес кейса по номеру повтора и номеру попытки; подклассы задают свою метку адреса. */
  protected readonly buildCaseEmail: (repeat: number, attempt: number) => string = data.buildEmail;

  /**
   * Перебирает адреса кейса и регистрирует первый свободный (код входа 401.0.10):
   * "Create a login", Accept в Terms of Use и Privacy Policy, ссылка "Confirm login" из письма.
   * Занятые адреса пропускаются: у них могут быть аккаунты или история входов.
   * @param registrant Страница отдельного контекста регистрации.
   * @returns Подтверждённый Email кейса.
   */
  async registerCaseEmail(registrant: GuestTechnicianRegistrationPage): Promise<string> {
    const repeat = test.info().repeatEachIndex;
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.buildCaseEmail(repeat, attempt);
      const code = await registrant.submitLogin(email);
      if (code !== data.loginCodes.unknownEmail) {
        test.info().annotations.push({
          type: 'prep',
          description: `Адрес кейса №${attempt} пропущен: код входа ${code}`,
        });
        continue;
      }
      await registrant.registerEmail(email);
      await registrant.confirmEmail(email);
      return email;
    }
    throw new Error(`Нет свободного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Cleanup: выходит из аккаунта ("Log out" на странице выбора портала, иначе сбросом сессии),
   * закрывает контекст регистрации и удаляет письма подтверждения кейса из ящика.
   * Новый профиль браузера для повторного прогона даёт новый контекст теста.
   */
  override async cleanCase(): Promise<void> {
    // После таймаута теста страница уже закрыта: выходить не из чего, а ошибка Cleanup скрыла бы причину падения.
    if (this.page.isClosed()) {
      test.info().annotations.push({ type: 'cleanup', description: 'Страница теста уже закрыта' });
    } else if (await this.logOutButton.isVisible()) {
      await this.click(this.logOutButton);
      await this.waitForRoute(data.routes.login);
    } else {
      await test.step(`Очистить cookies сессии браузера [адрес=${this.page.url()}]`, () =>
        this.page.context().clearCookies());
    }
    if (this.prepContext) {
      const context = this.prepContext;
      await test.step(`Закрыть контекст регистрации [адрес=${this.email}]`, () => context.close());
    }
    await this.registrant?.cleanCase();
  }

  /**
   * Сценарий AA-900050-001: вход нового подтверждённого пользователя без аккаунтов в браузере,
   * где он не авторизовывался, открывает страницу выбора портала с блоками TECHNICIAN
   * и FLEET MANAGER, в каждом кнопка "Access now".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFirstLoginPortalChooser({
    newUserPortalChooserPage: login,
    expectedResult,
  }: NewUserPortalChooserFixtures): Promise<void> {
    await login.submitFirstLogin();
    await login.checkVisibility(login.getAccessNowButton('fleetmanager'), expectedResult);
  }

  /**
   * Шаги 1–3 на странице "LOG IN TO EZ LYNK" и проверки 3.1, 3.2 и заголовка блока FLEET MANAGER (3.3);
   * кнопку "Access now" блока FLEET MANAGER проверяет сценарий кейса последним ассертом.
   */
  async submitFirstLogin(): Promise<void> {
    // Шаг 1: Email.
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    // Шаг 2: Password.
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.email);
    // Шаг 3: "Log in".
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await this.waitForRoute(data.routes.portal);
    await this.checkUrl(this.page, data.portalChooserUrl, {}, data.expected.portalChooser);
    await this.checkVisibility(this.modeSelector, data.expected.portalChooser);
    await this.checkText(
      this.getModeHeader('technician'),
      data.texts.technician,
      data.expected.technician,
    );
    await this.checkVisibility(this.getAccessNowButton('technician'), data.expected.technician);
    await this.checkText(
      this.getModeHeader('fleetmanager'),
      data.texts.fleetManager,
      data.expected.fleetManager,
    );
  }
}

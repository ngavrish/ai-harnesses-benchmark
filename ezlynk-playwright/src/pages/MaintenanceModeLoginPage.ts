import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { MAINTENANCE_MODE_ACCESS as modeData } from '../testdata/maintenanceModeAccess.js';
import { MAINTENANCE_MODE_LOGIN as data } from '../testdata/maintenanceModeLogin.js';
import { createRunEmail } from '../testdata/runData.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';
import { MaintenanceModeAccessPage } from './MaintenanceModeAccessPage.js';

type MaintenanceModeLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/maintenanceModeLoginFixtures.js').test>[2]
>[0];

/**
 * Страница администратора "Maintenance Mode" и формы "LOG IN TO EZ LYNK" во втором браузере:
 * техник A и кастомер без разрешения пытаются войти во время технических работ.
 */
export class MaintenanceModeLoginPage extends MaintenanceModeAccessPage {
  /** Браузерные контексты второго браузера (техник A) и кастомера. */
  private readonly contexts: BrowserContext[] = [];

  /** Форма входа во втором браузере, где входит техник A. */
  private technicianLoginPage?: Page;

  /** Форма входа кастомера без разрешения. */
  private customerLoginPage?: Page;

  /**
   * Email кастомера без разрешения с меткой прогона; номер повтора и попытки делает адрес новым
   * и при --repeat-each, где метка прогона воркера одна.
   */
  readonly customerEmail = createRunEmail(
    `${data.customerEmailTag}-${test.info().repeatEachIndex + test.info().retry * 100}`,
  );

  /**
   * Возвращает страницу формы входа техника A.
   * @returns Страница второго браузера.
   */
  get technicianPage(): Page {
    if (!this.technicianLoginPage) throw new Error('Второй браузер не открыт');
    return this.technicianLoginPage;
  }

  /**
   * Возвращает страницу формы входа кастомера.
   * @returns Страница кастомера.
   */
  get customerPage(): Page {
    if (!this.customerLoginPage) throw new Error('Браузер кастомера не открыт');
    return this.customerLoginPage;
  }

  /**
   * Находит заголовок экрана технических работ на странице.
   * @param page Страница пользователя, который пытался войти.
   * @returns Локатор заголовка "Cloud temporarily unavailable".
   */
  getMaintenanceHeader(page: Page): Locator {
    return page.locator('app-maintenance .public-content__header-text');
  }

  /**
   * Открывает новый браузерный контекст и запоминает его для Cleanup.
   * @param browser Браузер теста.
   * @returns Новая страница контекста.
   */
  async openContextPage(browser: Browser): Promise<Page> {
    const context = await browser.newContext();
    this.contexts.push(context);
    return context.newPage();
  }

  /**
   * Открывает форму "LOG IN TO EZ LYNK" на странице.
   * @param page Страница пользователя.
   */
  async openLoginForm(page: Page): Promise<void> {
    const { baseUrl } = data.technicianCredentials;
    await test.step(`Открыть форму входа [путь=${data.routes.login}]`, async () => {
      await page.goto(new URL(data.routes.login, baseUrl).href, { timeout: data.pageTimeoutMs });
      await expect(page.locator('input[name="email"]')).toBeVisible({
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Регистрирует кастомера без разрешения ("Create a login" + письмо "Confirm login")
   * и открывает для него форму входа без активной сессии.
   * @param browser Браузер теста.
   */
  async prepareCustomer(browser: Browser): Promise<void> {
    const page = await this.openContextPage(browser);
    const registrar = new LoginBlockAccountPage(page, page.context().request);
    await registrar.registerAndConfirm(this.customerEmail);
    await page.context().clearCookies();
    await this.openLoginForm(page);
    this.customerLoginPage = page;
  }

  /**
   * Выполняет Preconditions: администратор на "Maintenance Mode" с выключенным режимом,
   * зарегистрирован кастомер без разрешения, во втором браузере открыта форма входа.
   * @param browser Браузер теста для второго браузера и кастомера.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn();
    const state = await this.openMaintenanceMode();
    if (state.status) {
      // Режим мог включить параллельный прогон: ждём, пока он выключит его сам.
      await test.step(`Дождаться выключения режима [ожидание_мс=${modeData.foreignModeWaitMs}]`, () =>
        expect
          .poll(() => this.readMaintenanceStatus(), { timeout: modeData.foreignModeWaitMs })
          .toBe(false)
          .catch(() => undefined));
      if (await this.readMaintenanceStatus()) {
        await this.openMaintenanceMode();
        await this.toggleMaintenanceMode(modeData.disableButton, modeData.enableButton);
      }
      await this.openMaintenanceMode();
    }
    await this.checkVisibility(this.toggleButton.filter({ hasText: modeData.enableButton }));
    await this.prepareCustomer(browser);
    this.technicianLoginPage = await this.openContextPage(browser);
    await this.openLoginForm(this.technicianLoginPage);
    await this.openMaintenanceMode();
  }

  /**
   * Вводит Email и пароль в форму "LOG IN TO EZ LYNK", нажимает "Log in" и ждёт ответа входа.
   * @param page Страница с формой входа.
   * @param email Email пользователя.
   * @param password Пароль пользователя.
   * @returns Признак успешного ответа запроса входа.
   */
  async submitLogin(page: Page, email: string, password: string): Promise<boolean> {
    await this.fill(page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
    await page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    const response = this.waitForResponse(
      page,
      (candidate) =>
        candidate.request().method() === 'POST' &&
        new URL(candidate.url()).pathname === data.api.login,
    );
    await this.click(page.locator('form app-button').filter({ hasText: data.logInButton }));
    return (await response).ok();
  }

  /**
   * Закрывает второй браузер и браузер кастомера.
   */
  async closeLoginSessions(): Promise<void> {
    const contexts = this.contexts.splice(0);
    this.technicianLoginPage = undefined;
    this.customerLoginPage = undefined;
    for (const context of contexts) await context.close();
  }

  /**
   * Сценарий AA-901213-001: во время "Maintenance mode" вход техника A и кастомера без разрешения
   * не выполняется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginBlocked({
    maintenanceModeLoginPage: page,
    expectedResult,
  }: MaintenanceModeLoginFixtures): Promise<void> {
    const technician = data.technicianCredentials;
    const maintenanceUrl = new RegExp(`${data.routes.maintenance}$`);
    // Шаг 1: "Enable maintenance mode" → "Confirm".
    await page.toggleMaintenanceMode(modeData.enableButton, modeData.disableButton);
    // Шаг 2: вход техника A во втором браузере.
    const technicianOk = await page.submitLogin(
      page.technicianPage,
      technician.email,
      technician.password,
    );
    // 2.1: вход техника не выполнен — запрос входа отклонён, вместо портала экран технических работ.
    await page.checkEqual(technicianOk, false, 'Ответ входа техника A', data.expected.technician);
    await page.checkText(
      page.getMaintenanceHeader(page.technicianPage),
      data.maintenanceHeader,
      data.expected.technician,
    );
    await page.checkUrl(page.technicianPage, maintenanceUrl, {}, data.expected.technician);
    // Шаг 3: вход кастомера без разрешения.
    const customerOk = await page.submitLogin(
      page.customerPage,
      page.customerEmail,
      data.customerPassword,
    );
    // 3.1: вход кастомера не выполнен.
    await page.checkEqual(customerOk, false, 'Ответ входа кастомера', data.expected.customer);
    await page.checkText(
      page.getMaintenanceHeader(page.customerPage),
      data.maintenanceHeader,
      data.expected.customer,
    );
    await page.checkUrl(page.customerPage, maintenanceUrl, {}, expectedResult);
  }
}

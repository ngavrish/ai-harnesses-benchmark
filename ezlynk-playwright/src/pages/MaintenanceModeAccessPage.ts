import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { MAINTENANCE_MODE_ACCESS as data } from '../testdata/maintenanceModeAccess.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';
import { WebPageObject } from './WebPageObject.js';

type MaintenanceModeAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/maintenanceModeAccessFixtures.js').test>[2]
>[0];

/** Состояние режима технических работ из API администратора. */
type MaintenanceState = { status: boolean; endTime: string | null };

/** Страница администратора "Maintenance Mode" и вторая сессия техника A без разрешения. */
export class MaintenanceModeAccessPage extends WebPageObject {
  /** Браузерный контекст второй сессии техника A. */
  private technicianContext?: BrowserContext;

  /** Страница "Customers" техника A во второй сессии. */
  private technician?: SupportedVehiclesPage;

  /** Адрес открытой у техника страницы "Customers". */
  private customersUrl = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку включения и выключения режима технических работ.
   * @returns Локатор кнопки "Enable/Disable maintenance mode".
   */
  get toggleButton(): Locator {
    return this.page.locator('.maintenance-mode-container app-panel-body-section app-button');
  }

  /**
   * Находит кнопку "Confirm" окна подтверждения режима.
   * @returns Локатор кнопки подтверждения.
   */
  get confirmButton(): Locator {
    return this.page
      .locator('app-modal-responsive app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.confirmButton}\\s*$`) });
  }

  /**
   * Возвращает браузерную страницу техника A.
   * @returns Страница второй сессии.
   */
  get technicianPage(): Page {
    if (!this.technician) throw new Error('Сессия техника A не открыта');
    return this.technician.page;
  }

  /**
   * Находит заголовок экрана технических работ у техника.
   * @returns Локатор заголовка "Cloud temporarily unavailable".
   */
  get maintenanceHeader(): Locator {
    return this.technicianPage.locator('app-maintenance .public-content__header-text');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Maintenance Mode" и читает состояние режима из ответа стенда.
   * Кнопка до ответа всегда показывает "Enable", поэтому состояние берётся из API.
   * @returns Состояние режима технических работ.
   */
  async openMaintenanceMode(): Promise<MaintenanceState> {
    const { baseUrl } = data.adminCredentials;
    const state = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.state &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.maintenanceMode}]`, async () => {
      await this.page.goto(new URL(data.routes.maintenanceMode, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    const body = (await (await state).json()) as MaintenanceState;
    const label = body.status ? data.disableButton : data.enableButton;
    await this.waitFor(this.toggleButton.filter({ hasText: label }));
    return body;
  }

  /**
   * Читает состояние режима технических работ запросом сессии администратора.
   * @returns Признак включённого режима.
   */
  readMaintenanceStatus(): Promise<boolean> {
    return test.step(`Прочитать состояние режима [api=${data.api.state}]`, async () => {
      const { baseUrl } = data.adminCredentials;
      const response = await this.page.request.get(new URL(data.api.state, baseUrl).href);
      if (!response.ok()) throw new Error(`Состояние режима не прочитано: ${response.status()}`);
      return ((await response.json()) as MaintenanceState).status;
    });
  }

  /**
   * Нажимает кнопку режима, подтверждает окно "Confirm maintenance mode" и ждёт сохранения.
   * @param target Название кнопки до нажатия.
   * @param result Название кнопки после сохранения.
   */
  async toggleMaintenanceMode(target: string, result: string): Promise<void> {
    await this.click(this.toggleButton.filter({ hasText: target }));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.toggle &&
        response.ok(),
    );
    await this.click(this.confirmButton);
    await saved;
    await this.waitFor(this.toggleButton.filter({ hasText: result }));
  }

  /**
   * Выполняет Preconditions: администратор на "Maintenance Mode" с выключенным режимом,
   * техник A во второй сессии на странице "Customers".
   * @param browser Браузер теста для второй сессии.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn();
    const state = await this.openMaintenanceMode();
    if (state.status) {
      // Режим мог включить параллельный прогон кейса: ждём, пока он выключит его сам.
      await test.step(`Дождаться выключения режима [ожидание_мс=${data.foreignModeWaitMs}]`, () =>
        expect
          .poll(() => this.readMaintenanceStatus(), { timeout: data.foreignModeWaitMs })
          .toBe(false)
          .catch(() => undefined));
      if (await this.readMaintenanceStatus()) {
        await this.openMaintenanceMode();
        await this.toggleMaintenanceMode(data.disableButton, data.enableButton);
      }
      await this.openMaintenanceMode();
    }
    await this.checkVisibility(this.toggleButton.filter({ hasText: data.enableButton }));
    this.technicianContext = await browser.newContext();
    this.technician = new SupportedVehiclesPage(await this.technicianContext.newPage());
    await this.technician.prepareCase();
    this.customersUrl = this.technicianPage.url();
  }

  /**
   * Шаг 2: открывает заново страницу "Customers" в сессии техника A.
   * Приложение техника может само уйти на экран технических работ, тогда перезагрузка
   * прерывается (ERR_ABORTED) — открываем адрес "Customers" ещё раз.
   */
  async openCustomersAgain(): Promise<void> {
    const page = this.technicianPage;
    await test.step(`Открыть заново страницу клиентов [путь=${data.routes.customers}]`, async () => {
      try {
        if (page.url().includes(data.routes.customers)) {
          await page.reload({ timeout: data.loginTimeoutMs });
        } else {
          await page.goto(this.customersUrl, { timeout: data.loginTimeoutMs });
        }
      } catch (error) {
        if (!String(error).includes('ERR_ABORTED')) throw error;
        await page.waitForLoadState('load', { timeout: data.loginTimeoutMs });
        await page.goto(this.customersUrl, { timeout: data.loginTimeoutMs });
      }
    });
  }

  /**
   * Cleanup: выключает "Maintenance mode", если он включён, и проверяет состояние сервером.
   */
  async disableMaintenanceMode(): Promise<void> {
    if (await this.readMaintenanceStatus()) {
      await this.openMaintenanceMode();
      await this.toggleMaintenanceMode(data.disableButton, data.enableButton);
    }
    await this.checkEqual(await this.readMaintenanceStatus(), false, 'Режим "Maintenance mode"');
  }

  /**
   * Закрывает вторую сессию техника A и забывает её страницу.
   */
  async closeTechnicianSession(): Promise<void> {
    const context = this.technicianContext;
    this.technicianContext = undefined;
    this.technician = undefined;
    await context?.close();
  }

  /**
   * Сценарий AA-901208-001: техник без разрешения теряет доступ к сайту после включения режима.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianBlocked({
    maintenanceModeAccessPage: page,
    expectedResult,
  }: MaintenanceModeAccessFixtures): Promise<void> {
    // Шаг 1: "Enable maintenance mode".
    await page.toggleMaintenanceMode(data.enableButton, data.disableButton);
    // Шаг 2: техник A обновляет "Customers".
    await page.openCustomersAgain();
    // 2.1: вместо "Customers" техник видит экран технических работ.
    await page.checkText(page.maintenanceHeader, data.maintenanceHeader, data.expected.noAccess);
    await page.checkUrl(
      page.technicianPage,
      new RegExp(`${data.routes.technicianMaintenance}$`),
      {},
      expectedResult,
    );
  }
}

import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { MAINTENANCE_MODE_ADMIN_ACCESS as data } from '../testdata/maintenanceModeAdminAccess.js';
import { WebPageObject } from './WebPageObject.js';

type MaintenanceModeAdminAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/maintenanceModeAdminAccessFixtures.js').test>[2]
>[0];

/** Состояние режима технических работ из API администратора. */
type MaintenanceState = { status: boolean; endTime: string | null };

/** Страница администратора "Maintenance Mode" в двух независимых сессиях одного администратора. */
export class MaintenanceModeAdminAccessPage extends WebPageObject {
  /** Браузерный контекст второй сессии администратора. */
  private secondContext?: BrowserContext;

  /** Страница второй сессии администратора. */
  private secondSession?: Page;

  /**
   * Связывает страницу кейса с браузерной страницей первой сессии администратора.
   * @param page Страница первой сессии, которая включает режим.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Возвращает страницу второй сессии администратора.
   * @returns Страница второго браузера.
   */
  get secondPage(): Page {
    if (!this.secondSession) throw new Error('Вторая сессия администратора не открыта');
    return this.secondSession;
  }

  /**
   * Находит кнопку включения и выключения режима технических работ.
   * @param page Страница сессии администратора.
   * @returns Локатор кнопки "Enable/Disable maintenance mode".
   */
  findToggleButton(page: Page): Locator {
    return page.locator('.maintenance-mode-container app-panel-body-section app-button');
  }

  /**
   * Находит кнопку "Confirm" окна подтверждения режима.
   * @param page Страница сессии администратора.
   * @returns Локатор кнопки подтверждения.
   */
  findConfirmButton(page: Page): Locator {
    return page
      .locator('app-modal-responsive app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.confirmButton}\\s*$`) });
  }

  /**
   * Находит заголовок экрана технических работ.
   * @param page Страница сессии администратора.
   * @returns Локатор заголовка "Cloud temporarily unavailable".
   */
  findMaintenanceHeader(page: Page): Locator {
    return page.locator('app-maintenance .public-content__header-text');
  }

  /**
   * Выполняет вход администратором AA в указанной сессии.
   * @param page Страница сессии администратора.
   */
  async logIn(page: Page): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(page.locator('form app-button').filter({ hasText: data.logInButton }));
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Maintenance Mode" и читает состояние режима из ответа стенда.
   * Кнопка до ответа всегда показывает "Enable", поэтому состояние берётся из API.
   * @param page Страница сессии администратора.
   * @returns Состояние режима технических работ.
   */
  async openMaintenanceMode(page: Page): Promise<MaintenanceState> {
    const { baseUrl } = data.adminCredentials;
    const state = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.state &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await test.step(`Открыть раздел [путь=${data.routes.maintenanceMode}]`, async () => {
      await page.goto(new URL(data.routes.maintenanceMode, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    const body = (await (await state).json()) as MaintenanceState;
    const label = body.status ? data.disableButton : data.enableButton;
    await this.waitFor(this.findToggleButton(page).filter({ hasText: label }));
    return body;
  }

  /**
   * Читает состояние режима технических работ запросом первой сессии администратора.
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
   * Нажимает кнопку режима в первой сессии, подтверждает окно "Confirm maintenance mode"
   * и ждёт сохранения.
   * @param target Название кнопки до нажатия.
   * @param result Название кнопки после сохранения.
   */
  async toggleMaintenanceMode(target: string, result: string): Promise<void> {
    await this.click(this.findToggleButton(this.page).filter({ hasText: target }));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.toggle &&
        response.ok(),
    );
    saved.catch(() => undefined);
    await this.click(this.findConfirmButton(this.page));
    await saved;
    await this.waitFor(this.findToggleButton(this.page).filter({ hasText: result }));
  }

  /**
   * Выполняет Preconditions: администратор в двух независимых сессиях на "Maintenance Mode",
   * режим выключен.
   * @param browser Браузер теста для второй сессии.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn(this.page);
    const state = await this.openMaintenanceMode(this.page);
    if (state.status) {
      // Режим мог включить параллельный прогон другого кейса: ждём, пока он выключит его сам.
      await test.step(`Дождаться выключения режима [ожидание_мс=${data.foreignModeWaitMs}]`, () =>
        expect
          .poll(() => this.readMaintenanceStatus(), { timeout: data.foreignModeWaitMs })
          .toBe(false)
          .catch(() => undefined));
      if (await this.readMaintenanceStatus()) {
        await this.openMaintenanceMode(this.page);
        await this.toggleMaintenanceMode(data.disableButton, data.enableButton);
      }
      await this.openMaintenanceMode(this.page);
    }
    this.secondContext = await browser.newContext();
    this.secondSession = await this.secondContext.newPage();
    await this.logIn(this.secondSession);
    const secondState = await this.openMaintenanceMode(this.secondSession);
    await this.checkEqual(secondState.status, false, 'Режим во второй сессии');
    await this.checkVisibility(
      this.findToggleButton(this.page).filter({ hasText: data.enableButton }),
    );
  }

  /**
   * Шаг 2: открывает заново текущую страницу второй сессии (перезагрузка).
   * Если приложение само ушло на другой адрес и перезагрузка прервана (ERR_ABORTED),
   * дожидается загрузки и открывает раздел "Maintenance Mode" ещё раз.
   */
  async openSecondPageAgain(): Promise<void> {
    const page = this.secondPage;
    await test.step(`Открыть заново страницу второй сессии [путь=${data.routes.maintenanceMode}]`, async () => {
      try {
        await page.reload({ timeout: data.loginTimeoutMs });
      } catch (error) {
        if (!String(error).includes('ERR_ABORTED')) throw error;
        await page.waitForLoadState('load', { timeout: data.loginTimeoutMs });
        const { baseUrl } = data.adminCredentials;
        await page.goto(new URL(data.routes.maintenanceMode, baseUrl).href, {
          timeout: data.loginTimeoutMs,
        });
      }
    });
  }

  /**
   * Cleanup: выключает "Maintenance mode" из первой сессии (включившей режим)
   * и проверяет выключение сервером.
   */
  async disableMaintenanceMode(): Promise<void> {
    if (await this.readMaintenanceStatus()) {
      await this.openMaintenanceMode(this.page);
      await this.toggleMaintenanceMode(data.disableButton, data.enableButton);
    }
    await this.checkEqual(await this.readMaintenanceStatus(), false, 'Режим "Maintenance mode"');
  }

  /**
   * Закрывает вторую сессию администратора и забывает её страницу.
   */
  async closeSecondSession(): Promise<void> {
    const context = this.secondContext;
    this.secondContext = undefined;
    this.secondSession = undefined;
    await context?.close();
  }

  /**
   * Сценарий AA-901212-001: администратор включает режим в первом браузере, обновляет страницу
   * во втором; проверяется доступ администратора к вебу так, как его даёт стенд
   * (решение заказчика 07.12.2026): вторая сессия получает экран технических работ,
   * сессия администратора, включившая режим, сохраняет доступ к "Maintenance Mode".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminAccess({
    maintenanceModeAdminAccessPage: casePage,
    expectedResult,
  }: MaintenanceModeAdminAccessFixtures): Promise<void> {
    // Шаг 1: "Enable maintenance mode" в первом браузере.
    await casePage.toggleMaintenanceMode(data.enableButton, data.disableButton);
    // Шаг 2: во втором браузере обновить открытую страницу.
    await casePage.openSecondPageAgain();
    // 2.1 (поведение стенда): вторая сессия — экран технических работ.
    await casePage.checkText(
      casePage.findMaintenanceHeader(casePage.secondPage),
      data.maintenanceHeader,
      data.expected.secondSession,
    );
    await casePage.checkUrl(
      casePage.secondPage,
      new RegExp(`${data.routes.maintenanceScreen}$`),
      {},
      data.expected.secondSession,
    );
    // 2.1: администратор, включивший режим, сохраняет доступ к вебу.
    const state = await casePage.openMaintenanceMode(casePage.page);
    await casePage.checkEqual(
      state.status,
      true,
      'Режим "Maintenance mode" в сессии администратора',
    );
    await casePage.checkVisibility(
      casePage.findToggleButton(casePage.page).filter({ hasText: data.disableButton }),
      data.expected.adminSession,
    );
    await casePage.checkUrl(
      casePage.page,
      new RegExp(`${data.routes.maintenanceMode}$`),
      {},
      expectedResult,
    );
  }
}

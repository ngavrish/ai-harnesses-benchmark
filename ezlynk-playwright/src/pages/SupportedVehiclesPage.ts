import { test, type Locator, type Page, type Response } from '@playwright/test';
import { SUPPORTED_VEHICLES as data } from '../testdata/supportedVehicles.js';
import { WebPageObject } from './WebPageObject.js';

type SupportedVehiclesFixtures = Parameters<
  Parameters<typeof import('../testdata/supportedVehiclesFixtures.js').test>[2]
>[0];

/**
 * Проверяет, что ответ — список клиентов стартовой страницы "Customers".
 * @param response Ответ сервера.
 * @returns Признак ответа GET /api/Customer/list.
 */
function isCustomerList(response: Response): boolean {
  return new URL(response.url()).pathname === data.api.customerList;
}

/** Состояние вкладки типа машин после её открытия. */
type VehicleTabState = { tab: string; activeTab: string; hasVehicles: boolean };

/** Страница "Supported Vehicles" техника: таблица машин и вкладки по типам. */
export class SupportedVehiclesPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит глобальный спиннер загрузки, пока он виден.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит раздел "Help" бокового меню.
   * @returns Локатор переключателя раздела.
   */
  get helpMenuToggle(): Locator {
    return this.page.locator('.sidebar-menu a.dropdown-toggle').filter({ hasText: data.helpMenu });
  }

  /**
   * Находит пункт "Supported Vehicles" бокового меню.
   * @returns Локатор ссылки на страницу.
   */
  get supportedVehiclesMenuItem(): Locator {
    return this.page.locator('.sidebar-menu .dropdown-menu a').filter({ hasText: data.menuItem });
  }

  /**
   * Находит корень страницы "Supported Vehicles".
   * @returns Локатор компонента страницы.
   */
  get root(): Locator {
    return this.page.locator('app-supported-vehicles');
  }

  /**
   * Находит строки машин таблицы (без заголовков групп).
   * @returns Локатор строк машин.
   */
  get vehicleRows(): Locator {
    return this.root.locator('.table-body-section li:not(.group-name)');
  }

  /**
   * Находит заголовок столбца "Model".
   * @returns Локатор заголовка.
   */
  get modelHeader(): Locator {
    return this.root.locator('.table-header-section .section-model');
  }

  /**
   * Находит заголовок столбца "Cal ID".
   * @returns Локатор заголовка.
   */
  get calIdHeader(): Locator {
    return this.root.locator('.table-header-section .section-calId');
  }

  /**
   * Находит заголовок группы столбцов "Tokens For 1 Lynk".
   * @returns Локатор заголовка группы.
   */
  get tokensHeader(): Locator {
    return this.root.locator('.table-header-section .section-tokens.header-name');
  }

  /**
   * Находит заголовки столбцов группы "Tokens For 1 Lynk".
   * @returns Локатор подзаголовков планов.
   */
  get tokenPlanHeaders(): Locator {
    return this.root.locator('.tokens-capabilities-sub-header .lynk-header');
  }

  /**
   * Находит вкладку типа машин по видимому названию.
   * @param name Название вкладки в верхнем регистре.
   * @returns Локатор вкладки.
   */
  findTab(name: string): Locator {
    return this.root
      .locator('app-routed-tab .tab')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') });
  }

  /**
   * Находит активную вкладку.
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.root.locator('app-routed-tab .tab.active');
  }

  /** Учётная запись входа: техник A по умолчанию, наследники могут выбрать техника B. */
  protected readonly loginAccount: 'TECH_A' | 'TECH_B' = 'TECH_A';

  /**
   * Выполняет вход техником учётной записи loginAccount и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.readAccountCredentials(this.loginAccount);
    const emailVariable = `${this.loginAccount}_EMAIL`;
    await test.step(`Открыть форму входа [учётная_запись=${emailVariable}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "Customers" загружена.
   */
  async prepareCase(): Promise<void> {
    // Стартовая страница грузит список клиентов под глобальным спиннером, он перехватывает клики.
    const customersLoaded = this.page
      .waitForResponse(isCustomerList, { timeout: data.loginTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    await this.logIn();
    await test.step(`Дождаться загрузки стартовой страницы [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.customers}(\\?|$)`), {
        timeout: data.loginTimeoutMs,
      });
      if (!(await customersLoaded)) {
        // Стенд иногда оставляет "Customers" пустой без запроса списка: один раз перезагружаем страницу.
        const reloaded = this.page.waitForResponse(isCustomerList, {
          timeout: data.loginTimeoutMs,
        });
        await this.page.reload();
        await reloaded;
      }
      // До загрузки данных пользователя body держит класс global-loading и боковое меню скрыто.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Supported Vehicles" через раздел "Help" бокового меню и ждёт строк таблицы.
   */
  async openSupportedVehicles(): Promise<void> {
    await this.click(this.helpMenuToggle);
    await this.click(this.supportedVehiclesMenuItem);
    await test.step(`Дождаться страницы Supported Vehicles [путь=${data.routes.supportedVehicles}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.supportedVehicles}$`));
      await this.vehicleRows.first().waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Читает видимый текст элемента (верхний регистр задаёт CSS).
   * @param locator Элемент для чтения.
   * @param name Название элемента для отчёта.
   * @returns Текст без пробелов по краям.
   */
  async readVisibleText(locator: Locator, name: string): Promise<string> {
    await this.waitFor(locator);
    return test.step(`Прочитать текст [элемент=${name}]`, async () =>
      (await locator.innerText()).trim());
  }

  /**
   * Читает заголовки столбцов группы "Tokens For 1 Lynk".
   * @returns Заголовок и подзаголовок каждого столбца.
   */
  async readTokenPlanHeaders(): Promise<{ title: string; subtitle: string }[]> {
    await this.waitFor(this.tokenPlanHeaders.first());
    return test.step(`Прочитать столбцы группы [группа=${data.columns.tokens}]`, async () => {
      const result: { title: string; subtitle: string }[] = [];
      for (const header of await this.tokenPlanHeaders.all()) {
        result.push({
          title: (await header.locator('.lynk-header-title').innerText()).trim(),
          subtitle: (await header.locator('.lynk-header-subtitle').innerText()).trim(),
        });
      }
      return result;
    });
  }

  /**
   * Читает количество строк машин на открытой вкладке.
   * @returns Число строк.
   */
  readVehicleCount(): Promise<number> {
    return test.step(`Прочитать количество строк машин [таблица=${data.menuItem}]`, () =>
      this.vehicleRows.count());
  }

  /**
   * Открывает вкладку типа машин и собирает её состояние.
   * @param name Название вкладки.
   * @returns Название, активная вкладка и наличие строк машин.
   */
  async openVehicleTab(name: string): Promise<VehicleTabState> {
    await this.click(this.findTab(name));
    await this.waitFor(this.activeTab.filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') }));
    await this.waitFor(this.vehicleRows.first());
    const activeTab = await this.readVisibleText(this.activeTab, `активная вкладка ${name}`);
    const rows = await this.readVehicleCount();
    return { tab: name, activeTab, hasVehicles: rows > 0 };
  }

  /**
   * Сценарий AA-901114-001: "Supported Vehicles" в боковом меню → таблица и вкладки по типам машин.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSupportedVehiclesTable({
    supportedVehiclesPage: page,
    expectedResult,
  }: SupportedVehiclesFixtures): Promise<void> {
    // Шаг 1: Supported Vehicles в боковом меню.
    await page.openSupportedVehicles();
    const rows = await page.readVehicleCount();
    await page.checkMinimum(rows, 1, 'Строки машин', data.expected.vehicleList);
    const model = await page.readVisibleText(page.modelHeader, data.columns.model);
    await page.checkEqual(model, data.columns.model, 'Столбец Model', data.expected.modelColumn);
    const calId = await page.readVisibleText(page.calIdHeader, data.columns.calId);
    await page.checkEqual(calId, data.columns.calId, 'Столбец Cal ID', data.expected.calIdColumn);
    const tokens = await page.readVisibleText(page.tokensHeader, data.columns.tokens);
    await page.checkEqual(
      tokens,
      data.columns.tokens,
      'Группа Tokens For 1 Lynk',
      data.expected.tokenColumns,
    );
    const plans = await page.readTokenPlanHeaders();
    await page.checkDeepEqual(
      plans,
      data.columns.tokenPlans,
      'Столбцы Tokens For 1 Lynk',
      data.expected.tokenColumns,
    );
    // Шаг 2: просмотр вкладок по типам машин.
    const states: VehicleTabState[] = [];
    for (const tab of data.tabs) states.push(await page.openVehicleTab(tab));
    await page.checkDeepEqual(
      states,
      data.tabs.map((tab) => ({ tab, activeTab: tab, hasVehicles: true })),
      'Вкладки типов машин',
      expectedResult,
    );
  }
}

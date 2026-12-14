import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.w6.js';
import { CONFIGURATION_BREADCRUMBS as data } from '../testdata/configurationBreadcrumbs.js';
import { BaselineProfileCreationPage } from './BaselineProfileCreationPage.w6.js';

type ConfigurationBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationBreadcrumbsFixtures.w6.js').test>[2]
>[0];

/** Страница конфигурации администратора: хлебные крошки и возврат по ним к списку конфигураций. */
export class ConfigurationBreadcrumbsPage extends BaselineProfileCreationPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит ссылку "Configurations" в хлебных крошках.
   * @returns Локатор первой ссылки крошек.
   */
  get rootCrumbLink(): Locator {
    return this.page.locator('app-breadcrumbs a[test-id="breadcrumb_item_1"]');
  }

  /**
   * Находит последний (текущий) элемент хлебных крошек.
   * @returns Локатор названия последнего элемента.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит активную вкладку раздела "Baselines & Configurations".
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит заголовок столбца "Configuration Name" таблицы конфигураций.
   * @returns Локатор заголовка столбца.
   */
  get nameColumnHeader(): Locator {
    return this.page.locator('app-table-header-cell').filter({ hasText: data.nameColumn });
  }

  /**
   * Находит название конфигурации кейса в таблице вкладки "CONFIGURATIONS".
   * @returns Локатор названия конфигурации в строке таблицы.
   */
  get caseConfigurationName(): Locator {
    return this.page
      .locator('app-table-body-row .configuration-list__name')
      .filter({ hasText: data.configurationNamePattern });
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" и дожидается ответа списка конфигураций.
   */
  async openConfigurationsTab(): Promise<void> {
    await test.step(`Открыть вкладку CONFIGURATIONS [путь=${data.routes.configurations}]`, async () => {
      const listLoaded = this.page.waitForResponse(
        (response) => new URL(response.url()).pathname === data.api.list && response.ok(),
        { timeout: data.loadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.configurations, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
      await listLoaded;
    });
  }

  /**
   * Выполняет Preconditions: вход администратором и открытие страницы конфигурации кейса из списка.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openConfigurationsTab();
    await this.click(this.caseConfigurationName);
    await this.checkUrl(this.page, data.routes.configuration);
    await this.waitFor(this.lastCrumb);
  }

  /**
   * Сценарий AA-901183-001: хлебные крошки страницы конфигурации и возврат к списку конфигураций.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkConfigurationBreadcrumbs({
    configurationBreadcrumbsPage: page,
    expectedResult,
  }: ConfigurationBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: крошки страницы конфигурации.
    await page.checkText(page.lastCrumb, data.configurationNamePattern);
    await page.checkDeepEqual(
      (await page.breadcrumbs.allInnerTexts()).map((text) => text.trim()),
      [data.rootCrumb, data.configurationName],
      'Хлебные крошки страницы конфигурации',
      data.expected.chain,
    );
    // Шаг 2: ссылка "Configurations".
    await page.click(page.rootCrumbLink);
    await page.checkUrl(page.page, data.routes.configurationsList);
    await page.checkText(page.activeTab, data.configurationsTab);
    await page.checkVisibility(page.nameColumnHeader);
    await page.checkVisibility(page.caseConfigurationName, expectedResult);
  }
}

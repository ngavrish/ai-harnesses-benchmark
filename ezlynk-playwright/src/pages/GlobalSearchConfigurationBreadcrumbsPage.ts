import type { Locator, Page } from '@playwright/test';
import { GLOBAL_SEARCH_CONFIGURATION_BREADCRUMBS as data } from '../testdata/globalSearchConfigurationBreadcrumbs.js';
import { GlobalSearchConfigurationResultPage } from './GlobalSearchConfigurationResultPage.js';

type GlobalSearchConfigurationBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchConfigurationBreadcrumbsFixtures.js').test>[2]
>[0];

/**
 * Глобальный поиск техника A: переход по имени найденной конфигурации на её экран и хлебные крошки.
 * Preconditions и Cleanup — как в AA-901010 (своя Custom ECM конфигурация кейса, очистка поиска).
 */
export class GlobalSearchConfigurationBreadcrumbsPage extends GlobalSearchConfigurationResultPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex, data.buildConfigName(repeatIndex));
  }

  /**
   * Находит все элементы хлебных крошек экрана.
   * @returns Локатор элементов цепочки.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит первый элемент хлебных крошек (ссылку).
   * @returns Локатор ссылки первого элемента.
   */
  get breadcrumbRoot(): Locator {
    return this.page.locator('app-breadcrumbs a[test-id="breadcrumb_item_1"]');
  }

  /**
   * Сценарий AA-901011-001: переход по имени найденной конфигурации на её экран и хлебные крошки.
   * @param fixtures Подготовленная страница "Customers" и текст ожидаемого результата 2.2.
   */
  static async checkConfigurationBreadcrumbs({
    globalSearchConfigurationBreadcrumbsPage: page,
    expectedResult,
  }: GlobalSearchConfigurationBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: нажать иконку поиска и ввести "AAT-REAL Custom ECM".
    await page.click(page.searchIcon);
    await page.fill(page.searchInput, data.query);
    // Шаг 2: нажать имя конфигурации в найденной записи "Configuration".
    await page.click(page.configLink);
    // 2.1: открывается экран этой конфигурации.
    await page.checkUrl(
      page.page,
      data.buildConfigPageUrl(page.configId),
      {},
      data.expected.configPage,
    );
    await page.checkTitle(
      page.page,
      data.configPageTitle,
      'заголовок вкладки',
      data.expected.configPage,
    );
    // 2.2: хлебные крошки "Configurations" > имя конфигурации.
    await page.checkElementCount(
      page.breadcrumbItems,
      data.breadcrumbs.count,
      data.expected.breadcrumbs,
    );
    await page.checkText(
      page.breadcrumbRoot,
      data.breadcrumbs.rootTitle,
      data.expected.breadcrumbs,
    );
    await page.checkAttribute(
      page.breadcrumbRoot,
      'href',
      data.breadcrumbs.rootHref,
      {},
      data.expected.breadcrumbs,
    );
    await page.checkText(page.breadcrumbLast, page.configName, expectedResult);
  }
}

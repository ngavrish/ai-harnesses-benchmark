import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_BREADCRUMBS_TECH as data } from '../testdata/configurationBreadcrumbsTech.js';
import { ConfigurationRowContentPage } from './ConfigurationRowContentPage.js';

type TechConfigurationBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationBreadcrumbsTechFixtures.js').test>[2]
>[0];

/**
 * Страница конфигурации техника A (AA-900634-001): хлебные крошки "Configurations" > имя конфигурации
 * и возврат по ним к списку; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class TechConfigurationBreadcrumbsPage extends ConfigurationRowContentPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит элементы хлебных крошек.
   * @returns Локатор всех элементов крошек.
   */
  get crumbItems(): Locator {
    return this.page.locator(data.selectors.crumbs);
  }

  /**
   * Находит ссылку "Configurations" в хлебных крошках.
   * @returns Локатор первой крошки.
   */
  get rootCrumbLink(): Locator {
    return this.page.locator(data.selectors.rootCrumb);
  }

  /**
   * Находит последнюю (текущую) крошку с именем конфигурации.
   * @returns Локатор названия последней крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator(data.selectors.lastCrumb);
  }

  /**
   * Preconditions: открывает страницу своей конфигурации нажатием её имени в списке "Configurations".
   */
  async openConfigurationPage(): Promise<void> {
    const row = await this.scrollToConfiguration(this.customConfigName);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${this.customConfigName}]`, () =>
      this.page.waitForURL(data.configPageUrl));
    await this.waitFor(this.lastCrumb);
  }

  /**
   * Шаг 2: нажимает ссылку "Configurations" в крошках и дожидается первой порции списка.
   */
  async clickRootCrumb(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.click(this.rootCrumbLink);
    await test.step(`Дождаться списка конфигураций [путь=${data.routes.configurations}]`, async () => {
      await firstPage;
    });
  }

  /**
   * Сценарий AA-900634-001: крошки страницы конфигурации (1.1) и возврат по ним к "Configurations" (2.1).
   * @param fixtures Подготовленная страница конфигурации и текст пункта 2.1.
   */
  static async checkConfigurationBreadcrumbs({
    techConfigurationBreadcrumbsPage: page,
    expectedResult,
  }: TechConfigurationBreadcrumbsFixtures): Promise<void> {
    // Шаг 1 / 1.1: крошки "Configurations" > имя открытой конфигурации.
    await page.checkElementCount(page.crumbItems, 2, data.steps.crumbCount);
    await page.checkText(page.rootCrumbLink, data.rootCrumb, data.steps.rootCrumb);
    await page.checkText(page.lastCrumb, page.customConfigName, data.steps.lastCrumb);
    // Шаг 2 / 2.1: ссылка "Configurations" открывает список конфигураций.
    await page.clickRootCrumb();
    await page.checkUrl(page.page, data.configurationsUrl, {}, data.steps.listUrl);
    await page.checkTitle(page.page, data.pageTitle, undefined, data.steps.listTitle);
    const row = await page.scrollToConfiguration(page.customConfigName);
    await page.checkVisibility(row.first(), expectedResult);
  }
}

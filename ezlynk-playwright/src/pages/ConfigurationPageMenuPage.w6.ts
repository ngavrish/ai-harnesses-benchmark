import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.js';
import { CONFIGURATION_PAGE_MENU as data } from '../testdata/configurationPageMenu.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationPageMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationPageMenuFixtures.js').test>[2]
>[0];

/**
 * Меню 3dot на странице конфигурации техника A (AA-900637-001): кнопка 3dot блока
 * "CONFIGURATION INFO" открывает меню у custom- и extended-конфигураций; у default меню нет.
 * Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationPageMenuPage extends ConfigurationMainInfoPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   * @param customConfigName Имя своей конфигурации с меткой прогона; по умолчанию — имя кейса AA-900637.
   */
  constructor(
    page: Page,
    attempt: number,
    customConfigName: string = data.buildCustomConfigName(attempt),
  ) {
    super(page, attempt, customConfigName);
  }

  /**
   * Находит кнопку 3dot страницы конфигурации (блок "CONFIGURATION INFO").
   * @returns Локатор кнопки.
   */
  get pageMenuButton(): Locator {
    return this.configurationInfoPanel.locator(data.selectors.menuButton);
  }

  /**
   * Находит раскрытое меню 3dot страницы конфигурации с пунктами.
   * @returns Локатор раскрытого меню.
   */
  get pageMenuDropdown(): Locator {
    return this.configurationInfoPanel
      .locator(data.selectors.menuDropdown)
      .filter({ has: this.page.locator(data.selectors.menuItem) });
  }

  /**
   * Находит все кнопки 3dot меню конфигурации на странице.
   * @returns Локатор кнопок.
   */
  get allMenuButtons(): Locator {
    return this.page.locator(data.selectors.menuButton);
  }

  /**
   * Находит последнюю хлебную крошку с именем конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор крошки.
   */
  findLastCrumb(name: string): Locator {
    return this.page
      .locator(mainInfo.selectors.lastCrumb)
      .filter({ hasText: mainInfo.buildExactPattern(name) });
  }

  /**
   * Открывает страницу конфигурации кликом по имени в списке "Configurations" и дожидается блока
   * "CONFIGURATION INFO".
   * @param name Имя конфигурации.
   */
  async openConfigurationPage(name: string): Promise<void> {
    await this.openConfigurationsList();
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(mainInfo.configPageUrl));
    await this.waitFor(this.findLastCrumb(name));
    await this.waitFor(this.configurationInfoPanel);
  }

  /**
   * Нажимает кнопку с иконкой 3dot на странице конфигурации.
   */
  async openPageMenu(): Promise<void> {
    await this.click(this.pageMenuButton);
  }

  /**
   * Сценарий AA-900637-001: меню 3dot открывается на странице custom (1.1) и extended (2.1, 3.1);
   * на странице default меню 3dot недоступно (4.1).
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 4.1.
   */
  static async checkPageMenuOnlyCustomExtended({
    configurationPageMenuPage: page,
    expectedResult,
  }: ConfigurationPageMenuFixtures): Promise<void> {
    // Шаг 1: нажать 3dot на странице custom-конфигурации — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.steps.customMenu);
    // Шаг 2: открыть страницу extended-конфигурации — 2.1.
    await page.openConfigurationPage(data.extendedName);
    await page.checkUrl(page.page, data.configPageUrl, {}, data.steps.extendedPage);
    await page.checkVisibility(page.findLastCrumb(data.extendedName), data.steps.extendedPage);
    // Шаг 3: нажать 3dot на странице extended-конфигурации — 3.1.
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.steps.extendedMenu);
    // Шаг 4: открыть страницу default-конфигурации — 4.1, кнопки 3dot нет.
    await page.openConfigurationPage(data.defaultName);
    await page.checkElementCount(page.allMenuButtons, 0, expectedResult);
  }
}

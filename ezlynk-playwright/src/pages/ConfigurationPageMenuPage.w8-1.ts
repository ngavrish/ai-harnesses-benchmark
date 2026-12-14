import { test, type Locator } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w8.js';
import { CONFIGURATION_PAGE_MENU as data } from '../testdata/configurationPageMenu.w8.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.w8-1.js';

/**
 * Меню 3dot на странице конфигурации техника A: кнопка 3dot блока "CONFIGURATION INFO" и последняя
 * хлебная крошка с именем конфигурации.
 */
export class ConfigurationPageMenuPage extends ConfigurationMainInfoPage {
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
   * Открывает страницу конфигурации кликом по имени в уже загруженном списке "Configurations" и
   * дожидается блока "CONFIGURATION INFO".
   * @param name Имя конфигурации.
   */
  async openConfigurationFromList(name: string): Promise<void> {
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
}

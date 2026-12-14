import { type Locator } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as data } from '../testdata/configurationMainInfo.w8.js';
import { ConfigurationRowContentPage } from './ConfigurationRowContentPage.w8-1.js';

/**
 * Страница конфигурации техника A: панель "CONFIGURATION INFO" и переход к списку "Configurations".
 * Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationMainInfoPage extends ConfigurationRowContentPage {
  /**
   * Находит панель страницы конфигурации по заголовку.
   * @param title Заголовок панели.
   * @returns Локатор панели.
   */
  findPanel(title: RegExp): Locator {
    return this.page.locator(data.selectors.panel).filter({
      has: this.page.locator(data.selectors.panelHeader, { hasText: title }),
    });
  }

  /**
   * Находит панель "CONFIGURATION INFO".
   * @returns Локатор панели.
   */
  get configurationInfoPanel(): Locator {
    return this.findPanel(data.panelTitles.configurationInfo);
  }

  /**
   * Открывает список "Configurations" и дожидается первой порции строк.
   */
  async openConfigurationsList(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
  }
}

import { test, type Locator, type Page } from '@playwright/test';
import {
  CONFIGURATION_PAGE_TABS as data,
  type ExpectedTab,
} from '../testdata/configurationPageTabs.js';
import { ConfigurationRowContentPage } from './ConfigurationRowContentPage.js';

type ConfigurationPageTabsFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationPageTabsFixtures.js').test>[2]
>[0];

/**
 * Страница конфигурации техника A (AA-900633-001): вкладки "MAIN INFO" и "ECU PROFILES (N)";
 * Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationPageTabsPage extends ConfigurationRowContentPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит вкладку страницы конфигурации по подписи.
   * @param tab Ожидаемая вкладка.
   * @returns Локатор вкладки.
   */
  findTab(tab: ExpectedTab): Locator {
    return this.page.locator(data.tabSelector).filter({ hasText: tab.pattern });
  }

  /**
   * Шаг 1: открывает страницу конфигурации нажатием её имени в списке "Configurations".
   * @param name Имя конфигурации.
   */
  async openConfigurationPage(name: string): Promise<void> {
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl));
  }

  /**
   * Сценарий AA-900633-001: по клику на имя custom-конфигурации открывается её страница с вкладками
   * "MAIN INFO" и "ECU PROFILES (N)" (1.1).
   * @param fixtures Стартовая страница "Configurations" техника A и текст пункта 1.1.
   */
  static async checkConfigurationPageTabs({
    configurationPageTabsPage: page,
    expectedResult,
  }: ConfigurationPageTabsFixtures): Promise<void> {
    const [mainInfo, ecuProfiles] = data.tabs;
    if (!mainInfo || !ecuProfiles) throw new Error('Не заданы вкладки кейса');
    // Шаг 1: открыть страницу конфигурации нажатием имени в списке.
    await page.openConfigurationPage(page.customConfigName);
    // 1.1: вкладка "MAIN INFO".
    await page.checkVisibility(page.findTab(mainInfo), mainInfo.step);
    await page.checkText(page.findTab(mainInfo), mainInfo.pattern, mainInfo.step);
    // 1.1: вкладка "ECU PROFILES (N)".
    await page.checkVisibility(page.findTab(ecuProfiles), ecuProfiles.step);
    await page.checkText(page.findTab(ecuProfiles), ecuProfiles.pattern, expectedResult);
  }
}

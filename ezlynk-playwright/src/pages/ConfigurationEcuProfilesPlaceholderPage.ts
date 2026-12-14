import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_ECU_PROFILES_PLACEHOLDER as data } from '../testdata/configurationEcuProfilesPlaceholder.js';
import { GlobalSearchConfigurationResultPage } from './GlobalSearchConfigurationResultPage.w5.js';

type ConfigurationEcuProfilesPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesPlaceholderFixtures.js').test>[2]
>[0];

/**
 * Страница своей custom-конфигурации техника A без профилей: вкладка "ECU PROFILES" и её плейсхолдер.
 * Preconditions — вход техником A и своя Custom ECM конфигурация кейса (визард "Add configuration"),
 * стартовая вкладка MAIN INFO; Cleanup — удаление своей конфигурации (3dot → "Delete").
 */
export class ConfigurationEcuProfilesPlaceholderPage extends GlobalSearchConfigurationResultPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex, data.buildConfigName(repeatIndex));
  }

  /**
   * Находит вкладку страницы конфигурации по названию.
   * @param title Шаблон названия вкладки.
   * @returns Локатор ссылки вкладки.
   */
  getConfigTab(title: RegExp): Locator {
    return this.page.locator('a.tab').filter({ hasText: title });
  }

  /**
   * Находит плейсхолдер пустого списка профилей.
   * @returns Локатор плейсхолдера.
   */
  get placeholder(): Locator {
    return this.page.locator('app-table-empty-placeholder');
  }

  /**
   * Находит заголовок плейсхолдера.
   * @returns Локатор заголовка.
   */
  get placeholderTitle(): Locator {
    return this.placeholder.locator('h4');
  }

  /**
   * Находит текст плейсхолдера.
   * @returns Локатор текста.
   */
  get placeholderMessage(): Locator {
    return this.placeholder.locator('.message');
  }

  /**
   * Дожидается вкладки MAIN INFO своей конфигурации — стартовой страницы кейса.
   */
  async waitForMainInfo(): Promise<void> {
    const path = data.buildMainInfoPath(this.configId);
    await test.step(`Дождаться вкладки MAIN INFO конфигурации [путь=${path}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === path, { timeout: data.pageTimeoutMs });
      await this.getConfigTab(data.tabs.ecuProfiles).waitFor({ timeout: data.pageTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageTimeoutMs });
    });
    await this.checkText(this.breadcrumbLast, this.configName);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM конфигурация кейса, вкладка MAIN INFO.
   */
  async prepareEcuProfilesPlaceholderCase(): Promise<void> {
    await this.prepareCase();
    await this.deleteCaseConfigs();
    await this.configs.createCustomConfig('ECM', 'custom', this.configName);
    this.createdId = this.configs.getConfigId('ECM');
    await this.waitForMainInfo();
  }

  /**
   * Сценарий AA-900648-001: вкладка "ECU PROFILES" конфигурации без профилей показывает плейсхолдер.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата 1.2.
   */
  static async checkEcuProfilesPlaceholder({
    configurationEcuProfilesPlaceholderPage: page,
    expectedResult,
  }: ConfigurationEcuProfilesPlaceholderFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "ECU PROFILES".
    await page.click(page.getConfigTab(data.tabs.ecuProfiles));
    await page.checkUrl(page.page, data.buildEcuProfilesUrl(page.configId));
    // 1.1: плейсхолдер с заголовком "No ECU Profiles to display".
    await page.checkVisibility(page.placeholder, data.expected.placeholderTitle);
    await page.checkText(
      page.placeholderTitle,
      data.texts.placeholderTitle,
      data.expected.placeholderTitle,
    );
    // 1.2: в плейсхолдере текст "No ECU Profile is currently using this configuration.".
    await page.checkText(page.placeholderMessage, data.texts.placeholderMessage, expectedResult);
  }
}

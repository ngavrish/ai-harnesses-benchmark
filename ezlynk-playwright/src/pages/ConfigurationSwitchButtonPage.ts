import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_SWITCH_BUTTON as data } from '../testdata/configurationSwitchButton.js';
import { ConfigurationEcuProfilesPage } from './ConfigurationEcuProfilesPage.js';

type ConfigurationSwitchButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationSwitchButtonFixtures.js').test>[2]
>[0];

/**
 * Вкладка "ECU PROFILES" default-, custom- и extended-конфигураций техника A (AA-900646-001): кнопка
 * "Switch configuration" в строке профиля при наведении. Preconditions создают свою Custom ECM-конфигурацию и
 * черновую копию профиля на ней, Cleanup удаляет копию и конфигурацию; общие данные только читаются.
 */
export class ConfigurationSwitchButtonPage extends ConfigurationEcuProfilesPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt), data.buildCopyName(attempt));
  }

  /**
   * Находит строки списка вкладки "ECU PROFILES".
   * @returns Локатор строк.
   */
  get ecuProfileRows(): Locator {
    return this.page.locator(data.selectors.row);
  }

  /**
   * Находит строку профиля в списке вкладки "ECU PROFILES" по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строки.
   */
  findProfileRow(name: string): Locator {
    return this.ecuProfileRows.filter({
      has: this.page.locator(data.selectors.profileName, {
        hasText: data.buildExactPattern(name),
      }),
    });
  }

  /**
   * Находит кнопку "Switch configuration" в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор кнопки.
   */
  findSwitchButton(row: Locator): Locator {
    return row.first().locator(data.selectors.switchButton);
  }

  /**
   * Открывает вкладку "ECU PROFILES" конфигурации из списка "Configurations" и дожидается списка профилей.
   * @param name Имя конфигурации.
   */
  async openConfigurationEcuProfiles(name: string): Promise<void> {
    await this.openConfigurationsList();
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator(data.selectors.configName));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl, { timeout: data.loadTimeoutMs }));
    await this.waitFor(
      this.page.locator(data.selectors.lastCrumb).filter({ hasText: data.buildExactPattern(name) }),
    );
    await this.click(this.ecuProfilesTab);
    await test.step(`Дождаться вкладки ECU PROFILES [имя=${name}]`, () =>
      this.page.waitForURL(data.ecuProfilesUrl, { timeout: data.loadTimeoutMs }));
  }

  /**
   * Догружает ленивый список вкладки "ECU PROFILES" прокруткой, пока не появится строка профиля или не
   * загрузятся все N профилей из названия вкладки.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  async scrollToProfile(name: string): Promise<Locator> {
    const row = this.findProfileRow(name);
    const total = await this.readTabCounter();
    await test.step(`Прокрутить список профилей [профиль=${name}, всего=${total}]`, async () => {
      if (total > 0) await this.ecuProfileRows.first().waitFor({ timeout: data.loadTimeoutMs });
      let loaded = await this.ecuProfileRows.count();
      while ((await row.count()) === 0 && loaded < total) {
        await this.ecuProfileRows.last().scrollIntoViewIfNeeded();
        await this.ecuProfileRows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.ecuProfileRows.count();
      }
      await row.first().waitFor({ timeout: data.loadTimeoutMs });
      await row.first().scrollIntoViewIfNeeded();
    });
    return row;
  }

  /**
   * Наводит курсор на строку профиля в списке вкладки "ECU PROFILES".
   * @param name Имя профиля.
   * @returns Кнопка "Switch configuration" строки.
   */
  async hoverProfile(name: string): Promise<Locator> {
    const row = await this.scrollToProfile(name);
    await this.hover(row.first());
    return this.findSwitchButton(row);
  }

  /**
   * Проверяет, что кнопка "Switch configuration" в строке профиля доступна: видна, активна и подписана.
   * @param button Кнопка строки.
   * @param item Номер пункта Expected results.
   * @param configType Тип конфигурации профиля.
   * @param expectedResult Текст пункта для последнего assert (только для 5.1).
   */
  async checkSwitchButton(
    button: Locator,
    item: string,
    configType: string,
    expectedResult?: string,
  ): Promise<void> {
    await this.checkVisibility(button, data.buildButtonStep(item, configType, 'видна'));
    await this.checkEqual(
      await button.isEnabled(),
      true,
      'кнопка "Switch configuration" активна',
      data.buildButtonStep(item, configType, 'активна'),
    );
    await this.checkText(
      button,
      data.buttonText,
      expectedResult ?? data.buildButtonStep(item, configType, 'текст'),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация и черновая копия на ней,
   * стартовая страница — вкладка "ECU PROFILES" default-конфигурации.
   */
  async prepareSwitchButtonCase(): Promise<void> {
    await this.prepareEcuProfilesCase();
    await this.openConfigurationEcuProfiles(data.defaultConfig.name);
  }

  /**
   * Сценарий AA-900646-001: кнопка "Switch configuration" доступна при наведении на профиль с default- (1.1),
   * custom- (2.1, 3.1) и extended-конфигурацией (4.1, 5.1).
   * @param fixtures Открытая вкладка "ECU PROFILES" default-конфигурации и текст пункта 5.1.
   */
  static async checkSwitchButtonForAllConfigTypes({
    configurationSwitchButtonPage: page,
    expectedResult,
  }: ConfigurationSwitchButtonFixtures): Promise<void> {
    // Шаг 1: навести курсор на строку профиля с default-конфигурацией.
    const defaultButton = await page.hoverProfile(data.defaultConfig.profile);
    // 1.1: для профиля с default-конфигурацией доступна кнопка "Switch configuration".
    await page.checkSwitchButton(defaultButton, '1.1', 'default');

    // Шаг 2: открыть вкладку "ECU PROFILES" своей custom-конфигурации.
    await page.openConfigurationEcuProfiles(page.customConfigName);
    // 2.1: открывается список профилей, использующих custom-конфигурацию.
    const customRow = await page.scrollToProfile(page.copyName);
    await page.checkVisibility(customRow, data.steps.customList);
    await page.checkElementCount(
      page.ecuProfileRows,
      data.customProfileCount,
      data.steps.customCount,
    );

    // Шаг 3: навести курсор на строку профиля с custom-конфигурацией.
    const customButton = await page.hoverProfile(page.copyName);
    // 3.1: для профиля с custom-конфигурацией доступна кнопка "Switch configuration".
    await page.checkSwitchButton(customButton, '3.1', 'custom');

    // Шаг 4: открыть вкладку "ECU PROFILES" extended-конфигурации.
    await page.openConfigurationEcuProfiles(data.extendedConfig.name);
    // 4.1: открывается список профилей, использующих extended-конфигурацию.
    const extendedRow = await page.scrollToProfile(data.extendedConfig.profile);
    await page.checkVisibility(extendedRow, data.steps.extendedList);

    // Шаг 5: навести курсор на строку профиля с extended-конфигурацией.
    const extendedButton = await page.hoverProfile(data.extendedConfig.profile);
    // 5.1: для профиля с extended-конфигурацией доступна кнопка "Switch configuration".
    await page.checkSwitchButton(extendedButton, '5.1', 'extended', expectedResult);
  }
}

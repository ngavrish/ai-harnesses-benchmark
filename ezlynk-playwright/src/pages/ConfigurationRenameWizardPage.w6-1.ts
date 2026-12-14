import { type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w6.js';
import { CONFIGURATION_PAGE_MENU as menu } from '../testdata/configurationPageMenu.w6.js';
import { CONFIGURATION_RENAME_WIZARD as data } from '../testdata/configurationRenameWizard.w6.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w6-1.js';

type ConfigurationRenameWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRenameWizardFixtures.w6.js').test>[2]
>[0];

/**
 * Визард переименования конфигурации техника A (AA-900649-001): опция "Rename" меню 3dot страницы
 * custom- и extended-конфигурации открывает окно "Rename configuration" с именем этой конфигурации.
 * Preconditions создают свою Custom ECM-конфигурацию, Cleanup закрывает окно и удаляет её.
 */
export class ConfigurationRenameWizardPage extends ConfigurationPageMenuPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   * @param customConfigName Имя своей конфигурации с меткой прогона; по умолчанию — имя кейса AA-900649.
   */
  constructor(
    page: Page,
    attempt: number,
    customConfigName: string = data.buildCustomConfigName(attempt),
  ) {
    super(page, attempt, customConfigName);
  }

  /**
   * Находит опцию "Rename" в раскрытом меню 3dot страницы конфигурации.
   * @returns Локатор названия опции.
   */
  get renameOption(): Locator {
    return this.pageMenuDropdown
      .locator(data.selectors.menuItem)
      .locator(data.selectors.menuItemTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.renameOption) });
  }

  /**
   * Находит окно визарда "Rename configuration".
   * @returns Локатор окна.
   */
  get renameWizard(): Locator {
    return this.page.locator(data.selectors.modal).filter({
      has: this.page.locator(data.selectors.modalTitle, {
        hasText: mainInfo.buildExactPattern(data.wizardTitle),
      }),
    });
  }

  /**
   * Находит поле имени конфигурации в визарде переименования.
   * @returns Локатор поля.
   */
  get renameInput(): Locator {
    return this.renameWizard.locator(data.selectors.nameInput);
  }

  /**
   * Открывает визард переименования: опция "Rename" раскрытого меню 3dot.
   */
  async openRenameWizard(): Promise<void> {
    await this.click(this.renameOption);
    await this.waitFor(this.renameWizard);
  }

  /**
   * Закрывает визард переименования кнопкой закрытия окна без сохранения.
   */
  async closeRenameWizard(): Promise<void> {
    await this.click(this.renameWizard.locator(data.selectors.closeButton));
    await this.waitFor(this.renameWizard, 'detached');
  }

  /**
   * Cleanup: закрывает открытый визард переименования кнопкой "Cancel" без сохранения.
   */
  async closeOpenRenameWizard(): Promise<void> {
    if ((await this.renameWizard.count()) === 0) return;
    await this.click(this.renameWizard.locator(data.selectors.cancelButton));
    await this.waitFor(this.renameWizard, 'detached');
  }

  /**
   * Сценарий AA-900649-001: "Rename" в меню 3dot открывает визард переименования custom- (1.1–3.1) и
   * extended-конфигурации (4.1–6.1).
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 6.1.
   */
  static async checkRenameWizardOpens({
    configurationRenameWizardPage: page,
    expectedResult,
  }: ConfigurationRenameWizardFixtures): Promise<void> {
    const customName = page.customConfigName;
    // Шаг 1: нажать 3dot на странице custom-конфигурации — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.renameOption, data.steps.customMenu);
    // Шаг 2: выбрать "Rename" — 2.1, визард с именем custom-конфигурации.
    await page.openRenameWizard();
    await page.checkValue(page.renameInput, customName, data.steps.customWizard);
    // Шаг 3: закрыть визард без сохранения — 3.1.
    await page.closeRenameWizard();
    await page.checkElementCount(page.renameWizard, 0, data.steps.customClosed);
    await page.checkVisibility(page.findLastCrumb(customName), data.steps.customClosed);
    // Шаг 4: открыть страницу extended-конфигурации — 4.1.
    await page.openConfigurationPage(data.extendedName);
    await page.checkUrl(page.page, menu.configPageUrl, {}, data.steps.extendedPage);
    await page.checkVisibility(page.findLastCrumb(data.extendedName), data.steps.extendedPage);
    // Шаг 5: нажать 3dot на странице extended-конфигурации — 5.1.
    await page.openPageMenu();
    await page.checkVisibility(page.renameOption, data.steps.extendedMenu);
    // Шаг 6: выбрать "Rename" — 6.1, визард с именем extended-конфигурации.
    await page.openRenameWizard();
    await page.checkValue(page.renameInput, data.extendedName, expectedResult);
  }
}

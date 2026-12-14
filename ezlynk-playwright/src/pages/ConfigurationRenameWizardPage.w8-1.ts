import { type Locator } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w8.js';
import { CONFIGURATION_RENAME_WIZARD as data } from '../testdata/configurationRenameWizard.w8.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w8-1.js';

/**
 * Визард переименования конфигурации техника A: опция "Rename" меню 3dot страницы конфигурации
 * открывает окно "Rename configuration" с полем имени.
 */
export class ConfigurationRenameWizardPage extends ConfigurationPageMenuPage {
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
   * Находит кнопку сохранения "Rename" визарда переименования.
   * @returns Локатор кнопки.
   */
  get renameSubmitButton(): Locator {
    return this.renameWizard.locator(data.selectors.submitButton);
  }

  /**
   * Открывает визард переименования: опция "Rename" раскрытого меню 3dot.
   */
  async openRenameWizard(): Promise<void> {
    await this.click(this.renameOption);
    await this.waitFor(this.renameWizard);
  }

  /**
   * Cleanup: закрывает открытый визард переименования кнопкой "Cancel" без сохранения.
   */
  async closeOpenRenameWizard(): Promise<void> {
    if ((await this.renameWizard.count()) === 0) return;
    await this.click(this.renameWizard.locator(data.selectors.cancelButton));
    await this.waitFor(this.renameWizard, 'detached');
  }
}

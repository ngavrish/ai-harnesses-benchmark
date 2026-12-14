import { type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_LINK_CAL_IDS_WIZARD as data } from '../testdata/configurationLinkCalIdsWizard.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationLinkCalIdsWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationLinkCalIdsWizardFixtures.js').test>[2]
>[0];

/**
 * Визард связи конфигурации с Cal ID на вкладке "MAIN INFO" техника A (AA-900638-001): действие
 * "Link Cal IDs" в меню 3dot блока "LINKED CAL IDS" открывает визард. Preconditions создают свою
 * Custom ECM-конфигурацию, Cleanup закрывает визард без изменений и удаляет конфигурацию.
 */
export class ConfigurationLinkCalIdsWizardPage extends ConfigurationMainInfoPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Выполняет вход техником A; если портал после входа завис на загрузке (список клиентов не
   * запрошен), один раз открывает портал заново.
   */
  override async logIn(): Promise<void> {
    const customers = this.page
      .waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === data.api.customers,
        { timeout: data.portalBootTimeoutMs },
      )
      .then(() => true)
      .catch(() => false);
    await super.logIn();
    if (await customers) return;
    await this.openRoute(data.routes.customers);
  }

  /**
   * Находит пункт "Link Cal IDs" меню 3dot блока "LINKED CAL IDS".
   * @returns Локатор пункта меню.
   */
  get linkCalIdsOption(): Locator {
    return this.linkedCalIdsPanel
      .locator(data.selectors.menuItem)
      .filter({ hasText: data.linkOption });
  }

  /**
   * Находит шаг визарда связи конфигурации с Cal ID.
   * @returns Локатор шага визарда.
   */
  get wizardStep(): Locator {
    return this.page.locator(data.selectors.wizardStep);
  }

  /**
   * Находит заголовок первого шага визарда "1. Link Cal IDs".
   * @returns Локатор заголовка.
   */
  get wizardFirstStepTitle(): Locator {
    return this.wizardStep
      .locator(data.selectors.wizardStepTitle)
      .filter({ hasText: data.firstStepTitle });
  }

  /**
   * Находит строки списка Cal ID первого шага визарда.
   * @returns Локатор строк списка.
   */
  get wizardCalIdRows(): Locator {
    return this.wizardStep.locator(data.selectors.wizardCalIdRow);
  }

  /**
   * Находит кнопку "Cancel" визарда.
   * @returns Локатор кнопки.
   */
  get wizardCancelButton(): Locator {
    return this.wizardStep
      .locator(data.selectors.wizardFooterButton)
      .filter({ hasText: data.cancelButton });
  }

  /**
   * Открывает вкладку "MAIN INFO" своей конфигурации и проверяет, что визард связи закрыт.
   */
  async openCustomConfigMainInfo(): Promise<void> {
    await this.openConfigurationsList();
    await this.openMainInfo(this.customConfigName);
    await this.checkElementCount(this.page.locator(data.selectors.wizard), 0);
  }

  /**
   * Шаг 1: открывает меню 3dot блока "LINKED CAL IDS" и нажимает "Link Cal IDs".
   */
  async clickLinkCalIds(): Promise<void> {
    await this.click(this.linkedCalIdsPanel.locator(data.selectors.menuButton));
    await this.waitFor(this.linkCalIdsOption);
    await this.click(this.linkCalIdsOption);
  }

  /**
   * Cleanup: закрывает визард кнопкой "Cancel", если он открыт, не меняя связей Cal ID.
   */
  async closeWizard(): Promise<void> {
    if (this.page.isClosed() || (await this.wizardStep.count()) === 0) return;
    await this.click(this.wizardCancelButton);
    await this.waitFor(this.page.locator(data.selectors.wizard), 'detached');
  }

  /**
   * Сценарий AA-900638-001: "Link Cal IDs" открывает визард связи конфигурации с Cal ID (1.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 1.1.
   */
  static async checkLinkCalIdsOpensWizard({
    configurationLinkCalIdsWizardPage: page,
    expectedResult,
  }: ConfigurationLinkCalIdsWizardFixtures): Promise<void> {
    // Шаг 1: нажать "Link Cal IDs".
    await page.clickLinkCalIds();
    // 1.1: открыт визард — список Cal ID и заголовок шага "1. Link Cal IDs".
    await page.checkVisibility(page.wizardCalIdRows.first(), data.steps.wizardCalIds);
    await page.checkVisibility(page.wizardFirstStepTitle, expectedResult);
  }
}

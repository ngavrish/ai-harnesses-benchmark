import { type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_DELETE_MODAL as data } from '../testdata/configurationDeleteModal.js';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.js';
import { CONFIGURATION_PAGE_MENU as menu } from '../testdata/configurationPageMenu.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w6.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ConfigurationDeleteModalFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationDeleteModalFixtures.js').test>[2]
>[0];

/**
 * Окно удаления конфигурации техника A (AA-900651-001): опция "Delete" меню 3dot страницы
 * custom- и extended-конфигурации открывает окно "Delete this configuration?", "Cancel" закрывает его
 * без удаления. Preconditions создают свои Custom ECM и Extended ECM-конфигурации, Cleanup закрывает
 * окно без подтверждения и удаляет их.
 */
export class ConfigurationDeleteModalPage extends ConfigurationPageMenuPage {
  /** Имя своей Extended ECM-конфигурации кейса. */
  readonly extendedConfigName: string;
  /** Создаёт и удаляет свою Extended ECM-конфигурацию. */
  private readonly extendedCreator: SwitchCustomConfigPage;
  /** Идентификатор своей Extended ECM-конфигурации (для Cleanup). */
  private extendedConfigId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих конфигураций.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
    this.extendedCreator = new SwitchCustomConfigPage(page, attempt);
    this.extendedConfigName = data.buildExtendedConfigName(attempt);
  }

  /**
   * Находит опцию "Delete" в раскрытом меню 3dot страницы конфигурации.
   * @returns Локатор названия опции.
   */
  get deleteOption(): Locator {
    return this.pageMenuDropdown
      .locator(data.selectors.menuItem)
      .locator(data.selectors.menuItemTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.deleteOption) });
  }

  /**
   * Находит окно удаления конфигурации (любое открытое).
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator(data.selectors.deleteModal);
  }

  /**
   * Находит заголовок "Delete this configuration?" окна удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal
      .locator(data.selectors.modalTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.modalTitle) });
  }

  /**
   * Preconditions: создаёт свою неиспользуемую Extended ECM-конфигурацию с меткой прогона.
   */
  async createExtendedConfig(): Promise<void> {
    await this.extendedCreator.createCustomConfig('ECM', 'extended', this.extendedConfigName);
    this.extendedConfigId = this.extendedCreator.getConfigId('ECM');
  }

  /**
   * Выбирает опцию "Delete" раскрытого меню 3dot.
   */
  async selectDeleteOption(): Promise<void> {
    await this.click(this.deleteOption);
  }

  /**
   * Нажимает "Cancel" в окне удаления и дожидается его закрытия.
   */
  async closeDeleteModal(): Promise<void> {
    await this.click(
      this.deleteModal
        .locator(data.selectors.button)
        .filter({ hasText: mainInfo.buildExactPattern(data.cancelButton) }),
    );
    await this.waitFor(this.deleteModal, 'detached');
  }

  /**
   * Cleanup: закрывает открытое окно удаления кнопкой "Cancel" без подтверждения.
   */
  async closeOpenDeleteModal(): Promise<void> {
    if ((await this.deleteModal.count()) === 0) return;
    await this.closeDeleteModal();
  }

  /**
   * Cleanup: удаляет свою Extended ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteExtendedConfig(): Promise<void> {
    const id = this.extendedConfigId;
    if (id === undefined || !isRunName(this.extendedConfigName)) return;
    await this.extendedCreator.deleteConfig(id);
    this.extendedConfigId = undefined;
  }

  /**
   * Сценарий AA-900651-001: "Delete" в меню 3dot открывает окно "Delete this configuration?" для
   * custom- (1.1–3.1) и extended-конфигурации (4.1–6.1).
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 6.1.
   */
  static async checkDeleteModalOpens({
    configurationDeleteModalPage: page,
    expectedResult,
  }: ConfigurationDeleteModalFixtures): Promise<void> {
    const customName = page.customConfigName;
    // Шаг 1: нажать 3dot на странице custom-конфигурации — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.deleteOption, data.steps.customMenu);
    // Шаг 2: выбрать "Delete" — 2.1.
    await page.selectDeleteOption();
    await page.checkVisibility(page.deleteModalTitle, data.steps.customModal);
    // Шаг 3: "Cancel" — 3.1, окно закрыто, страница custom-конфигурации открыта.
    await page.closeDeleteModal();
    await page.checkElementCount(page.deleteModal, 0, data.steps.customClosed);
    await page.checkUrl(page.page, menu.configPageUrl, {}, data.steps.customNotDeleted);
    await page.checkVisibility(page.findLastCrumb(customName), data.steps.customNotDeleted);
    // Шаг 4: открыть страницу extended-конфигурации — 4.1.
    await page.openConfigurationPage(page.extendedConfigName);
    await page.checkUrl(page.page, menu.configPageUrl, {}, data.steps.extendedPage);
    await page.checkVisibility(
      page.findLastCrumb(page.extendedConfigName),
      data.steps.extendedPage,
    );
    // Шаг 5: нажать 3dot на странице extended-конфигурации — 5.1.
    await page.openPageMenu();
    await page.checkVisibility(page.deleteOption, data.steps.extendedMenu);
    // Шаг 6: выбрать "Delete" — 6.1.
    await page.selectDeleteOption();
    await page.checkVisibility(page.deleteModalTitle, expectedResult);
  }
}

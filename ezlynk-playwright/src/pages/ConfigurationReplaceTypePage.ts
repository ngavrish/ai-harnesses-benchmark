import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { CONFIGURATION_REPLACE_TYPE as data } from '../testdata/configurationReplaceType.js';
import { CustomConfigMapsPage } from './CustomConfigMapsPage.w7.js';

type ConfigurationReplaceTypeFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationReplaceTypeFixtures.js').test>[2]
>[0];

/**
 * Страница своей Custom ECM-конфигурации техника A: меню 3dot, окно "EFFECT OF REPLACEMENT" и шаг
 * "1. SELECT TYPE" визарда замены (кейс AA-900657-001). Preconditions — своя конфигурация с меткой прогона и
 * profile_1 (черновая копия "AAT-REAL AA-900675 copy"), переключённый на неё; Cleanup — закрыть визард без
 * сохранения, удалить копию и конфигурацию.
 */
export class ConfigurationReplaceTypePage extends CustomConfigMapsPage {
  /** Признак входа техником A: без него уборка данных не выполняется. */
  private caseSessionReady = false;
  /** Время появления шага визарда по performance.now() браузера (задержка кнопки "Cancel"). */
  private wizardShownAt: number | undefined;

  /**
   * Возвращает имя profile_1 кейса.
   * @returns Имя копии с меткой прогона.
   */
  override get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает имя Custom ECM-конфигурации кейса.
   * @returns Имя конфигурации с меткой прогона.
   */
  override get caseConfigName(): string {
    return data.configName;
  }

  /**
   * Находит кнопку с иконкой 3dot на странице конфигурации.
   * @returns Локатор кнопки меню.
   */
  get configMenuButton(): Locator {
    return this.page.locator('app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит опцию "Replace" открытого дропдауна.
   * @returns Локатор пункта меню.
   */
  get replaceMenuItem(): Locator {
    return this.getMenuItem(data.menu.replace);
  }

  /**
   * Находит окно "EFFECT OF REPLACEMENT".
   * @returns Локатор окна.
   */
  get disclaimer(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.disclaimer.title }),
    });
  }

  /**
   * Находит заголовок окна "EFFECT OF REPLACEMENT".
   * @returns Локатор заголовка.
   */
  get disclaimerTitle(): Locator {
    return this.disclaimer.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "OK" окна "EFFECT OF REPLACEMENT".
   * @returns Локатор кнопки.
   */
  get disclaimerOkButton(): Locator {
    return this.disclaimer
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.disclaimer.ok}\\s*$`) });
  }

  /**
   * Находит кнопку закрытия окна "EFFECT OF REPLACEMENT" (отменяет замену).
   * @returns Локатор кнопки.
   */
  get disclaimerCloseButton(): Locator {
    return this.disclaimer.locator('app-modal-close-button');
  }

  /**
   * Находит видимый шаг визарда замены конфигурации.
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator(
      'app-replace-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит все шаги визарда замены, включая скрытые.
   * @returns Локатор шагов.
   */
  get anyWizardStep(): Locator {
    return this.page.locator('app-replace-ecu-map-config-modal app-modal-wizard-step');
  }

  /**
   * Находит заголовок текущего шага визарда замены.
   * @returns Локатор заголовка.
   */
  get replaceWizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит радиокнопку типа конфигурации на шаге визарда по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom" или "type-extended").
   * @returns Локатор радиокнопки.
   */
  getTypeRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"]`);
  }

  /**
   * Находит точку радиокнопки типа конфигурации.
   * @param suffix Суффикс test-id радиокнопки.
   * @returns Локатор точки.
   */
  getTypeRadioDot(suffix: string): Locator {
    return this.getTypeRadio(suffix).locator('.dot');
  }

  /**
   * Находит отмеченные точки радиокнопок типа на шаге визарда.
   * @returns Локатор отмеченных точек.
   */
  get checkedTypeDots(): Locator {
    return this.wizardStep.locator('app-radio .dot.checked');
  }

  /**
   * Находит кнопку "Cancel" текущего шага визарда замены.
   * @returns Локатор кнопки.
   */
  get wizardCancelButton(): Locator {
    return this.wizardStep.locator('app-modal-footer app-button[test-id$="_back"]');
  }

  /**
   * Открывает страницу конфигурации кейса и дожидается кнопки 3dot.
   */
  async openCaseConfigPage(): Promise<void> {
    const id = this.getConfigId('ECM');
    const loaded = this.startSlowApiWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.waitFor(this.configMenuButton);
    await this.checkElementCount(this.anyWizardStep, 0);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, profile_1 (копия
   * "AAT-REAL AA-900675 copy"), переключённый на неё, и стартовая страница — страница конфигурации.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.createCustomConfig('ECM', 'custom', this.caseConfigName);
    await this.copyCaseProfile();
    await this.openFilesTab('draft', this.caseId);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.openSwitchModal();
    await this.waitForSwitchSelection();
    await this.selectConfig('ECM', this.caseConfigName);
    await this.confirmSwitch();
    await this.checkDeepEqual(
      await this.readCaseConfig('ECM'),
      { name: this.caseConfigName, type: data.customType },
      'ECM-конфигурация profile_1',
    );
    await this.openCaseConfigPage();
  }

  /**
   * Нажимает "OK" в окне "EFFECT OF REPLACEMENT" (чекбокс "Don't show this again" не трогается)
   * и запоминает момент появления шага визарда.
   */
  async confirmDisclaimer(): Promise<void> {
    await this.click(this.disclaimerOkButton);
    await this.waitFor(this.replaceWizardTitle);
    this.wizardShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Cleanup: закрывает визард замены кнопкой "Cancel" (или окно "EFFECT OF REPLACEMENT" крестиком) без сохранения.
   */
  async closeReplaceWizard(): Promise<void> {
    if (!this.caseSessionReady) return;
    if (await this.wizardStep.count()) {
      const since = this.wizardShownAt ?? (await this.page.evaluate(() => performance.now()));
      await this.waitForClickDelay(since);
      await this.click(this.wizardCancelButton);
      await this.waitFor(this.anyWizardStep.first(), 'detached');
    }
    if (await this.disclaimer.count()) {
      await this.click(this.disclaimerCloseButton);
      await this.waitFor(this.disclaimer, 'detached');
    }
  }

  /**
   * Cleanup кейса: закрыть визард без сохранения, удалить profile_1 и конфигурацию кейса этого прогона.
   */
  async cleanUpReplaceCase(): Promise<void> {
    if (!this.caseSessionReady) return;
    await cleanUpAll([
      () => this.closeReplaceWizard(),
      async () => {
        await this.deleteCustomCaseProfiles();
        await this.deleteCustomCaseConfig();
      },
    ]);
  }

  /**
   * Сценарий AA-900657-001: 3dot → "Replace" → "OK" в окне "EFFECT OF REPLACEMENT"; визард замены открыт на
   * шаге "1. SELECT TYPE", текущий тип конфигурации (Custom) выбран по умолчанию.
   * @param fixtures Стартовая страница конфигурации кейса и текст пункта 3.2.
   */
  static async checkReplaceCurrentType({
    configurationReplaceTypePage: page,
    expectedResult,
  }: ConfigurationReplaceTypeFixtures): Promise<void> {
    const { expected, wizard } = data;

    // Шаг 1: кнопка с иконкой 3dot.
    await page.click(page.configMenuButton);
    await page.checkVisibility(page.replaceMenuItem, expected.menu);

    // Шаг 2: опция "Replace".
    await page.click(page.replaceMenuItem);
    await page.checkVisibility(page.disclaimer, expected.disclaimer);
    await page.checkText(page.disclaimerTitle, data.disclaimer.title, expected.disclaimer);

    // Шаг 3: кнопка "OK" в окне "EFFECT OF REPLACEMENT".
    await page.confirmDisclaimer();
    await page.checkVisibility(page.wizardStep, expected.wizard);
    await page.checkText(page.replaceWizardTitle, wizard.title, expected.wizard);

    await page.checkTextContains(
      page.getTypeRadio(wizard.currentTypeRadio),
      wizard.currentTypeLabel,
      expected.currentType,
    );
    await page.checkClass(
      page.getTypeRadioDot(wizard.otherTypeRadio),
      data.uncheckedDotClass,
      expected.currentType,
    );
    await page.checkCheckbox(
      page.getTypeRadio(wizard.currentTypeRadio).locator('input'),
      {},
      expected.currentType,
    );
    await page.checkElementCount(page.checkedTypeDots, 1, expected.currentType);
    await page.checkClass(
      page.getTypeRadioDot(wizard.currentTypeRadio),
      data.checkedDotClass,
      expectedResult,
    );
  }
}

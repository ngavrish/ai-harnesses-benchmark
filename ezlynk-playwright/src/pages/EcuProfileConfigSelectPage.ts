import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CONFIG_SELECT as data } from '../testdata/ecuProfileConfigSelect.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileAddDetailsPage } from './EcuProfileAddDetailsPage.wip.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ConfigSelectFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigSelectFixtures.js').test>[2]
>[0];

/**
 * Шаг "4. Select configuration" визарда "Add ECU Profile" и подготовка кейса AA-900427-001:
 * своя Custom ECM-конфигурация Cal ID, не-OEM ECM-файл "AAT-REAL ECMTCM 1" и визард на шаге 4.
 */
export class EcuProfileConfigSelectPage extends EcuProfileAddDetailsPage {
  /** Визард "Add configuration" и удаление конфигурации в той же сессии техника A. */
  private readonly configCreator: SwitchCustomConfigPage;

  /** Идентификатор своей Custom ECM-конфигурации (для Cleanup). */
  private customConfigId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.configCreator = new SwitchCustomConfigPage(page, repeatIndex);
  }

  /**
   * Находит список "ECM CONFIGURATION" видимого шага.
   * @returns Локатор блока списка ECM.
   */
  get ecmConfigList(): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', {
        hasText: data.buildExactText(data.ecmListBadge),
      }),
    });
  }

  /**
   * Находит пункт "No configuration" списка ECM.
   * @returns Локатор пункта.
   */
  get ecmNoConfigItem(): Locator {
    return this.ecmConfigList.locator('.list-item._no-config');
  }

  /**
   * Находит пункты конфигураций списка ECM с бейджем типа.
   * @param type Текст бейджа типа (Default, Extended, Custom).
   * @returns Локатор пунктов этого типа.
   */
  getConfigItemsByType(type: string): Locator {
    return this.ecmConfigList.locator('.list-item._config').filter({
      has: this.page.locator('app-badge-config-type app-badge', {
        hasText: data.buildExactText(type),
      }),
    });
  }

  /**
   * Находит пункт списка ECM по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор пункта.
   */
  getConfigItem(name: string): Locator {
    return this.ecmConfigList.locator('.list-item._config').filter({
      has: this.page.locator('.list-item__config-name', { hasText: data.buildExactText(name) }),
    });
  }

  /**
   * Находит пункт своей Custom-конфигурации кейса.
   * @returns Локатор пункта.
   */
  get customConfigItem(): Locator {
    return this.getConfigItem(data.customConfigName);
  }

  /**
   * Читает непрозрачность иконки галочки пункта списка после её проявления.
   * @param item Пункт списка конфигураций.
   * @returns Значение CSS opacity иконки.
   */
  async readCheckIconOpacity(item: Locator): Promise<string> {
    const icon = item.locator('.check-icon');
    return test.step(`Прочитать непрозрачность иконки галочки [локатор=${icon}]`, async () => {
      const handle = await icon.elementHandle();
      if (!handle) throw new Error('Нет иконки галочки у пункта списка');
      await this.page
        .waitForFunction(
          ([element, opacity]) => getComputedStyle(element as Element).opacity === opacity,
          [handle, data.checkedOpacity] as const,
          { timeout: data.checkIconTimeoutMs },
        )
        .catch(() => undefined);
      return icon.evaluate((element) => getComputedStyle(element).opacity);
    });
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию Cal ID кейса через визард "Add configuration".
   */
  async createCaseConfig(): Promise<void> {
    await this.configCreator.createCustomConfig('ECM', 'custom', data.customConfigName);
    this.customConfigId = this.configCreator.getConfigId('ECM');
  }

  /**
   * Удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteCaseConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(data.customConfigName)) return;
    await this.configCreator.deleteConfig(id);
    this.customConfigId = undefined;
  }

  /**
   * Открывает визард "Add ECU Profile" и доводит его до шага "4. Select configuration":
   * имя с меткой прогона, ECM-файл с ответом "No".
   */
  async openConfigurationStep(): Promise<void> {
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openWizardStep('Next', data.stepTitles.name);

    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openWizardStep('Next', data.stepTitles.upload);

    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.openWizardStep('Next', data.stepTitles.configuration);
    await this.waitFor(this.customConfigItem);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация, скачивание ECM-файла,
   * визард создания ECU-профиля на шаге "4. Select configuration".
   */
  async prepareConfigSelectCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.createCaseConfig();
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
    await this.openConfigurationStep();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля, удаляет скачанный файл и свою конфигурацию.
   */
  async cleanUpConfigSelectCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCreationWizard(),
      () => this.deleteDownloadedFiles(),
      () => this.deleteCaseConfig(),
    ]);
  }

  /**
   * Сценарий AA-900427-001: нажатие имени Custom-конфигурации отмечает её галочкой,
   * "Next" открывает шаг "5. Add details".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigSelection({
    configSelectPage: page,
    expectedResult,
  }: ConfigSelectFixtures): Promise<void> {
    const { expected, configTypes } = data;
    await page.checkText(page.activeTitle, data.buildExactText(data.stepTitles.configuration));

    // Шаг 1: нажать имя своей Custom-конфигурации в списке "ECM CONFIGURATION".
    await page.click(page.customConfigItem.locator('.list-item__config-name'));

    // 1.1: в списке есть "No configuration", Default-, Extended- и Custom-конфигурации.
    await page.checkText(
      page.ecmNoConfigItem,
      data.buildExactText(data.noConfiguration),
      expected.listTypes,
    );
    for (const type of Object.values(configTypes))
      await page.checkVisibility(page.getConfigItemsByType(type).first(), expected.listTypes);
    await page.checkElementCount(
      page.getConfigItemsByType(configTypes.custom).and(page.customConfigItem),
      1,
      expected.listTypes,
    );

    // 1.2: у выбранной Custom-конфигурации видна галочка.
    await page.checkClass(page.customConfigItem, data.checkedClass, expected.checkIcon);
    await page.checkVisibility(page.customConfigItem.locator('.check-icon'), expected.checkIcon);
    await page.checkEqual(
      await page.readCheckIconOpacity(page.customConfigItem),
      data.checkedOpacity,
      'непрозрачность галочки выбранной Custom-конфигурации',
      expected.checkIcon,
    );

    // Шаг 2: Next; 2.1: шаг "5. Add details".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      data.buildExactText(data.stepTitles.details),
      expectedResult,
    );
  }
}

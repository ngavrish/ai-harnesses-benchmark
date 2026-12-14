import { test, type Locator, type Response } from '@playwright/test';
import {
  type CustomConfigPassExpected,
  CUSTOM_CONFIG_CREATION as data,
} from '../testdata/customConfigCreation.js';
import type { ConfigModule } from '../testdata/switchCustomConfig.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type CustomConfigCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/customConfigCreationFixtures.js').test>[2]
>[0];

/** Модули кейса в порядке шагов. */
const CASE_MODULES: ConfigModule[] = ['ECM', 'TCM'];

/**
 * Раздел "Configurations" техника A, визард "Add configuration" и страница созданной конфигурации
 * (кейс AA-900653-001). Preconditions — вход техником A и список "Configurations"; Cleanup — удалить
 * созданные кейсом конфигурации.
 */
export class CustomConfigCreationPage extends SwitchCustomConfigPage {
  /** Признак входа техником A: без него уборка данных не выполняется. */
  private caseSessionReady = false;
  /** Время появления шага "1. Select type and module" по performance.now() браузера. */
  private typeStepShownAt = 0;

  /**
   * Находит кнопку "Add configuration" над таблицей конфигураций.
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__button-add');
  }

  /**
   * Находит пункт "Configurations" бокового меню.
   * @returns Локатор ссылки бокового меню.
   */
  get configurationsSidebarLink(): Locator {
    return this.page.locator(`a.sidebar-item[href="${data.routes.configurations}"]`);
  }

  /**
   * Находит строки таблицы списка "Configurations".
   * @returns Локатор строк.
   */
  get configRows(): Locator {
    return this.page.locator('app-configs-list app-table-body-row');
  }

  /**
   * Находит поле загрузки файла на шаге "2. Upload configuration file".
   * @returns Локатор поля загрузки.
   */
  get fileUploader(): Locator {
    return this.configStep.locator('app-file-uploader');
  }

  /**
   * Находит последний элемент хлебных крошек (имя открытой конфигурации).
   * @returns Локатор имени в хлебных крошках.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Находит поле "Configuration file" страницы конфигурации.
   * @returns Локатор поля.
   */
  get configFilePair(): Locator {
    return this.page.locator('app-pair').filter({ hasText: data.pairLabels.file });
  }

  /**
   * Находит поле "Type" со значением Custom на странице конфигурации.
   * @returns Локатор поля.
   */
  get customTypePair(): Locator {
    return this.page.locator('app-pair').filter({ hasText: data.typeCustom });
  }

  /**
   * Находит скрытое поле переключателя шага "1. Select type and module".
   * @param suffix Суффикс test-id ("type-custom", "module-ecm" и т. п.).
   * @returns Локатор input переключателя.
   */
  getRadioInput(suffix: string): Locator {
    return this.configStep.locator(`app-radio[test-id$="_radio_${suffix}"] input[type="radio"]`);
  }

  /**
   * Находит отображаемую точку переключателя шага "1. Select type and module".
   * @param suffix Суффикс test-id.
   * @returns Локатор точки переключателя.
   */
  getRadioDot(suffix: string): Locator {
    return this.configStep.locator(`app-radio[test-id$="_radio_${suffix}"] .dot`);
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница — "Configurations".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.openConfigurations();
  }

  /**
   * Нажимает "Add configuration" и дожидается шага выбора типа и модуля.
   */
  async openAddWizard(): Promise<void> {
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getConfigRadio(data.radios.custom));
    this.typeStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает "Next" шага выбора типа и модуля после задержки кнопки.
   */
  async submitTypeStep(): Promise<void> {
    await this.waitForClickDelay(this.typeStepShownAt);
    await this.click(this.configNextButton);
  }

  /**
   * Загружает файл конфигурации модуля и дожидается его проверки стендом.
   * ECM — sample_config.csv (ссылка "Sample file"), TCM — "AAT-PREP SD TCM config.csv".
   * @param module ECM или TCM.
   * @returns Имя загруженного файла.
   */
  async attachConfigFile(module: ConfigModule): Promise<string> {
    const file =
      module === 'ECM'
        ? await this.saveSampleFile()
        : {
            name: data.files.tcm.name,
            mimeType: data.files.tcm.mimeType,
            buffer: Buffer.from(data.files.tcm.text),
          };
    const validated = this.startSlowApiWait('POST', '/api/ecuMapConfigs/validateFile');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileUploader.locator('input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, `файл ${file.name} принят стендом`);
    await this.waitFor(this.fileUploader.locator('app-single-file'));
    return file.name;
  }

  /**
   * Завершает создание: файл → "Next" → имя → "Next" → (Cal ID не привязываются) "Next" → "Next" → "Create".
   * @param module ECM или TCM.
   * @param name Имя конфигурации.
   * @returns Ответ стенда на создание и имя загруженного файла.
   */
  async finishCreation(
    module: ConfigModule,
    name: string,
  ): Promise<{ response: Response; fileName: string }> {
    await this.recordConfigStepShown();
    const fileName = await this.attachConfigFile(module);
    await this.submitConfigStep(this.configNextButton, data.wizardTitles.name);
    await this.fill(this.configStep.locator('input[formcontrolname="name"]'), name);
    await this.submitConfigStep(this.configNextButton, data.wizardTitles.calIds);
    await this.submitConfigStep(this.configNextButton, data.wizardTitles.comments);
    await this.submitConfigStep(this.configNextButton, data.wizardTitles.notes);
    const notesShownAt = await this.page.evaluate(() => performance.now());
    const created = this.startSlowApiWait('POST', data.api.configs);
    await this.waitForClickDelay(notesShownAt);
    await this.click(
      this.configStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.create) }),
    );
    return { response: await created(), fileName };
  }

  /**
   * Открывает "Configurations" в боковом меню и дожидается загруженного списка.
   */
  async openConfigurationsFromSidebar(): Promise<void> {
    await this.click(this.configurationsSidebarLink);
    await test.step(`Дождаться страницы списка [путь=${data.routes.configurations}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.configurations, {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.waitFor(this.configRows.first());
  }

  /**
   * Cleanup кейса: удаляет конфигурации ECM и TCM с run-именами этого прогона и повтора.
   */
  async cleanUpCreationCase(): Promise<void> {
    if (!this.caseSessionReady) return;
    const names = CASE_MODULES.map((module) => data.buildConfigName(module));
    const leftovers = (await this.readConfigs()).filter((item) => names.includes(item.name));
    for (const config of leftovers) await this.deleteConfig(config.id);
  }

  /**
   * Проверяет, что переключатель выбран, а соседний в том же блоке — нет.
   * @param selected Суффикс выбранного переключателя.
   * @param other Суффикс второго переключателя блока.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkRadioSelected(selected: string, other: string, expectedResult: string): Promise<void> {
    await this.checkCheckbox(this.getRadioInput(selected), {}, expectedResult);
    await this.checkClass(this.getRadioDot(selected), data.checkedClass, expectedResult);
    await this.checkCheckbox(this.getRadioInput(other), { not: true }, expectedResult);
    await this.checkClass(this.getRadioDot(other), data.uncheckedClass, expectedResult);
  }

  /**
   * Шаги 1–5 (ECM) или 7–11 (TCM): визард "Add configuration" → CUSTOM → модуль → "Next" → файл, имя,
   * создание; открывается страница созданной конфигурации.
   * @param module ECM или TCM.
   * @param expected Пункты Expected results прохода.
   */
  async checkCustomConfigPass(
    module: ConfigModule,
    expected: CustomConfigPassExpected,
  ): Promise<void> {
    const name = data.buildConfigName(module);
    const moduleRadio = module === 'ECM' ? data.radios.ecm : data.radios.tcm;
    const otherModuleRadio = module === 'ECM' ? data.radios.tcm : data.radios.ecm;

    // Шаг 1/7: кнопка "Add configuration".
    await this.openAddWizard();
    await this.checkVisibility(this.configStepTitle, expected.wizard);
    await this.checkText(this.configStepTitle, data.wizardTitles.selectType, expected.wizard);

    // Шаг 2/8: "CUSTOM CONFIGURATION".
    await this.click(this.getConfigRadio(data.radios.custom));
    await this.checkRadioSelected(data.radios.custom, data.radios.extended, expected.type);

    // Шаг 3/9: модуль.
    await this.click(this.getConfigRadio(moduleRadio));
    await this.checkRadioSelected(moduleRadio, otherModuleRadio, expected.module);

    // Шаг 4/10: "Next".
    await this.submitTypeStep();
    await this.checkText(this.configStepTitle, data.wizardTitles.upload, expected.next);
    await this.checkVisibility(this.fileUploader, expected.next);

    // Шаг 5/11: файл, имя и завершение создания.
    const { response, fileName } = await this.finishCreation(module, name);
    await this.checkEqual(
      response.ok(),
      true,
      `стенд создал конфигурацию ${module}`,
      expected.created,
    );
    const id = ((await response.json()) as { id: number }).id;
    await test.step(`Дождаться страницы конфигурации [путь=${data.routes.buildConfigInfo(id)}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.buildConfigInfo(id), {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.checkUrl(
      this.page,
      data.buildRoutePattern(data.routes.buildConfigInfo(id)),
      {},
      expected.created,
    );
    await this.checkTitle(
      this.page,
      data.pageTitles.config,
      'страница конфигурации',
      expected.created,
    );
    await this.checkText(this.lastBreadcrumb, data.buildExactPattern(name), expected.created);
    await this.checkTextContains(this.configFilePair, module, expected.created);
    await this.checkTextContains(this.configFilePair, fileName, expected.created);
    await this.checkElementCount(this.customTypePair, 1, expected.created);
    const saved = (await this.readConfigs()).filter((item) => item.id === id);
    await this.checkDeepEqual(
      saved.map((item) => item.name),
      [name],
      `конфигурация ${id} в списке конфигураций техника`,
      expected.created,
    );
  }

  /**
   * Сценарий AA-900653-001: custom ECM (шаги 1–5), "Configurations" в боковом меню (шаг 6),
   * custom TCM (шаги 7–11); после создания открывается страница созданной конфигурации.
   * @param fixtures Стартовая страница "Configurations" и текст пункта 11.1.
   */
  static async checkCustomConfigCreation({
    customConfigCreationPage: page,
    expectedResult,
  }: CustomConfigCreationFixtures): Promise<void> {
    const { expected } = data;

    // Шаги 1–5: custom ECM-конфигурация.
    await page.checkCustomConfigPass('ECM', expected.ECM);

    // Шаг 6: "Configurations" в боковом меню.
    await page.openConfigurationsFromSidebar();
    await page.checkUrl(
      page.page,
      data.buildRoutePattern(data.routes.configurations),
      {},
      expected.list,
    );
    await page.checkTitle(page.page, data.pageTitles.list, 'список конфигураций', expected.list);
    await page.checkVisibility(
      [page.configRows.first(), page.addConfigurationButton],
      expected.list,
    );

    // Шаги 7–11: custom TCM-конфигурация.
    await page.checkCustomConfigPass('TCM', expected.TCM);
    await page.checkText(
      page.lastBreadcrumb,
      data.buildExactPattern(data.buildConfigName('TCM')),
      expectedResult,
    );
  }
}

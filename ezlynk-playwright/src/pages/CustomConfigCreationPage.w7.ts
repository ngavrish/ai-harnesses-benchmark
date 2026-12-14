import { expect, test, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  type CustomConfigPassExpected,
  CUSTOM_CONFIG_CREATION as data,
} from '../testdata/customConfigCreation.w7.js';
import type { ConfigModule } from '../testdata/switchCustomConfig.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type CustomConfigCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/customConfigCreationFixtures.w7.js').test>[2]
>[0];

/** Файл для поля загрузки конфигурации. */
type ConfigFile = { name: string; mimeType: string; buffer: Buffer };

/**
 * Раздел "Configurations" техника A, визард "Add configuration" и страница созданной конфигурации
 * (кейс AA-900653-001). Preconditions — вход техником A и список "Configurations"; Cleanup — удалить
 * через UI по id только конфигурации, созданные этим прогоном (id из ответа на "Create" в визарде).
 */
export class CustomConfigCreationPage extends EcuProfileBinaryDownloadPage {
  /** Признак входа техником A: без него уборка данных не выполняется. */
  private caseSessionReady = false;
  /** Время появления текущего шага визарда по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Идентификаторы конфигураций, созданных этим прогоном. */
  private readonly ownConfigIds: number[] = [];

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
   * Находит отображаемый шаг визарда "Add configuration".
   * @returns Локатор шага.
   */
  get configStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок отображаемого шага визарда "Add configuration".
   * @returns Локатор заголовка шага.
   */
  get configStepTitle(): Locator {
    return this.configStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Next" отображаемого шага визарда "Add configuration".
   * @returns Локатор кнопки.
   */
  get configNextButton(): Locator {
    return this.configStep.locator('app-modal-footer app-button[test-id$="_next"]');
  }

  /**
   * Находит видимый спиннер загрузки страницы.
   * @returns Локатор первого видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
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
   * Находит метку переключателя шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm", "module-tcm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.configStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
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
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение, по методу и пути.
   * @param method HTTP-метод.
   * @param path Точный путь запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowApiWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.configStepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.configNextButton);
    await this.checkText(this.configStepTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница — "Configurations".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.openConfigurations();
  }

  /**
   * Открывает раздел "Configurations" и дожидается его списка и ухода спиннера.
   */
  async openConfigurations(): Promise<void> {
    const listed = this.startSlowApiWait('GET', data.api.configs);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
  }

  /**
   * Нажимает "Add configuration" и дожидается шага выбора типа и модуля.
   */
  async openAddWizard(): Promise<void> {
    const typeRadio = this.getConfigRadio(data.radios.custom);
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    // Окно визарда на медленном стенде отрисовывается дольше стандартного ожидания элемента.
    await test.step(`Дождаться окна визарда конфигурации [локатор=${typeRadio}]`, () =>
      expect(typeRadio).toBeVisible({ timeout: data.slowResponseTimeoutMs }));
    await this.recordConfigStepShown();
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<ConfigFile> {
    const sampleFileName = data.files.ecm;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.configStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться скачивания файла [файл=${sampleFileName}]`, () =>
      pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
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
    const validated = this.startSlowApiWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileUploader.locator('input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, `файл ${file.name} принят стендом`);
    await this.waitFor(this.fileUploader.locator('app-single-file'));
    return file.name;
  }

  /**
   * Завершает создание: файл → "Next" → имя → "Next" → (Cal ID не привязываются) "Next" → "Next" → "Create".
   * Запоминает id созданной конфигурации из ответа стенда на "Create" для уборки.
   * @param module ECM или TCM.
   * @param name Имя конфигурации.
   * @returns Ответ стенда на создание, id конфигурации и имя загруженного файла.
   */
  async finishCreation(
    module: ConfigModule,
    name: string,
  ): Promise<{ response: Response; id: number; fileName: string }> {
    await this.recordConfigStepShown();
    const fileName = await this.attachConfigFile(module);
    await this.submitConfigStep(data.wizardTitles.name);
    await this.fill(this.configStep.locator('input[formcontrolname="name"]'), name);
    await this.submitConfigStep(data.wizardTitles.calIds);
    await this.submitConfigStep(data.wizardTitles.comments);
    await this.submitConfigStep(data.wizardTitles.notes);
    const created = this.startSlowApiWait('POST', data.api.configs);
    await this.waitForClickDelay();
    await this.click(
      this.configStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.create) }),
    );
    const response = await created();
    const id = response.ok() ? ((await response.json()) as { id: number }).id : 0;
    if (id) this.ownConfigIds.push(id);
    return { response, id, fileName };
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
   * Удаляет свою конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации, созданной этим прогоном.
   */
  async deleteOwnConfigById(id: number): Promise<void> {
    const apiPath = data.api.buildConfig(id);
    const loaded = this.startSlowApiWait('GET', apiPath);
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(
      this.page
        .locator('app-context-menu-item')
        .filter({ hasText: data.buildExactPattern(data.menu.delete) }),
    );
    const deleted = this.startSlowApiWait('DELETE', apiPath);
    await this.click(
      this.page
        .locator('app-delete-modal app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.delete) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Cleanup кейса: удаляет через UI по id только конфигурации, созданные этим прогоном.
   */
  async cleanUpCreationCase(): Promise<void> {
    if (!this.caseSessionReady) return;
    while (this.ownConfigIds.length > 0) {
      const id = this.ownConfigIds[0] ?? 0;
      await this.deleteOwnConfigById(id);
      this.ownConfigIds.shift();
    }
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
    await this.waitForClickDelay();
    await this.click(this.configNextButton);
    await this.checkText(this.configStepTitle, data.wizardTitles.upload, expected.next);
    await this.checkVisibility(this.fileUploader, expected.next);

    // Шаг 5/11: файл, имя и завершение создания.
    const { response, id, fileName } = await this.finishCreation(module, name);
    await this.checkEqual(
      response.ok(),
      true,
      `стенд создал конфигурацию ${module}`,
      expected.created,
    );
    const infoPath = data.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${infoPath}]`, () =>
      this.page.waitForURL((url) => url.pathname === infoPath, {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.checkUrl(this.page, data.buildRoutePattern(infoPath), {}, expected.created);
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

import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  type ExtendedConfigModule,
  EXTENDED_CONFIG_CREATION as data,
} from '../testdata/extendedConfigCreation.w8.js';
import { SWITCH_CUSTOM_CONFIG as switchData } from '../testdata/switchCustomConfig.w7.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w8.js';

type ExtendedConfigCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/extendedConfigCreationFixtures.w8.js').test>[2]
>[0];

/** Пункты Expected results одного прохода визарда (ECM — 1.1–5.1, TCM — 7.1–11.1). */
type WizardExpectations = {
  wizard: string;
  type: string;
  module: string;
  upload: string;
  created: string;
};

/** Файл для поля загрузки: имя, тип и содержимое. */
type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/**
 * Страница "Configurations" техника A и визард "Add configuration" для Extended default конфигураций
 * (AA-900654-001): создание Extended ECM и Extended TCM открывает страницу созданной конфигурации.
 * Preconditions — вход и раздел "Configurations", Cleanup — удаление созданных конфигураций.
 */
export class ExtendedConfigCreationPage extends ConfigurationCreationPage {
  /** Момент появления текущего шага визарда по часам браузера (для задержки app-button). */
  private configStepShownAt = 0;
  /** sample_config.csv, скачанный ссылкой "Sample file" (один раз за прогон). */
  private sampleFile: UploadFile | undefined;
  /** Имена конфигураций кейса по модулям (с номером повтора и меткой прогона). */
  readonly configNames: Record<ExtendedConfigModule, string>;
  /** Идентификаторы созданных конфигураций по модулям (для Cleanup). */
  private readonly createdIds = new Map<ExtendedConfigModule, number>();
  /** Вход выполнен — Cleanup может обращаться к стенду. */
  private loggedIn = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена конфигураций.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.configNames = {
      ECM: data.buildConfigName('ECM', attempt),
      TCM: data.buildConfigName('TCM', attempt),
    };
  }

  /**
   * Находит переключатель шага "1. SELECT TYPE AND MODULE" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-extended", "module-ecm", "module-tcm").
   * @returns Локатор переключателя.
   */
  getRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"]`);
  }

  /**
   * Находит пару "подпись — значение" на странице конфигурации по подписи.
   * @param label Подпись пары.
   * @returns Локатор пары.
   */
  getInfoPair(label: string): Locator {
    return this.page.locator('app-pair').filter({ hasText: new RegExp(`^\\s*${label}\\b`) });
  }

  /**
   * Находит последнюю хлебную крошку с именем конфигурации.
   * @returns Локатор крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие "Configurations".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.loggedIn = true;
  }

  /**
   * Нажимает "Add configuration" и запоминает момент появления шага для задержки кнопок.
   */
  async openAddConfiguration(): Promise<void> {
    await this.openWizard();
    await this.recordConfigStepShown();
  }

  /**
   * Находит кнопку "Next" отображаемого шага визарда.
   * @returns Локатор кнопки.
   */
  get configNextButton(): Locator {
    return this.wizardStep.locator('app-modal-footer app-button[test-id$="_next"]');
  }

  /**
   * Находит пункт открытого контекстного меню по точному тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.buildExactPattern(text) });
  }

  /**
   * Ставит ожидание ответа стенда на запрос, отправленный приложением (метод и точный путь).
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowApiWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: switchData.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   * @param since Время performance.now() браузера, от которого отсчитывается задержка.
   */
  async waitForClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${switchData.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: switchData.buttonClickDelayMs },
        { timeout: switchData.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки (один раз за прогон).
   * Временный файл загрузки — без расширения, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки.
   */
  async saveSampleFile(): Promise<UploadFile> {
    if (this.sampleFile) return this.sampleFile;
    const { sampleFileName } = switchData.configWizard;
    const pending = this.page.waitForEvent('download', {
      timeout: switchData.slowResponseTimeoutMs,
    });
    pending.catch(() => undefined);
    await this.click(this.wizardStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться скачивания файла [файл=${sampleFileName}]`, () =>
      pending);
    await this.checkEqual(download.suggestedFilename(), sampleFileName, 'имя файла примера');
    const buffer = await readFile(await download.path());
    this.sampleFile = { name: sampleFileName, mimeType: 'text/csv', buffer };
    return this.sampleFile;
  }

  /**
   * Удаляет свою конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации из ответа на "Create".
   */
  async deleteOwnConfigById(id: number): Promise<void> {
    const loaded = this.startSlowApiWait('GET', switchData.api.buildConfig(id));
    await this.openRoute(switchData.routes.buildConfigInfo(id));
    await loaded();
    await this.visibleSpinner.first().waitFor({
      state: 'hidden',
      timeout: switchData.slowResponseTimeoutMs,
    });
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(switchData.menu.delete));
    const deleted = this.startSlowApiWait('DELETE', switchData.api.buildConfig(id));
    await this.click(
      this.page
        .locator('app-delete-modal app-button')
        .filter({ hasText: data.buildExactPattern(switchData.buttons.delete) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Выбирает вариант переключателя шага "1. SELECT TYPE AND MODULE".
   * @param suffix Суффикс test-id варианта.
   */
  async selectRadio(suffix: string): Promise<void> {
    await this.click(this.getRadio(suffix).locator('label'));
  }

  /**
   * Нажимает "Next" и дожидается шага с заданным заголовком.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitNext(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay(this.configStepShownAt);
    await this.click(this.configNextButton);
    await this.checkText(this.wizardTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Загружает файл конфигурации модуля на шаге "2. UPLOAD CONFIGURATION FILE" и дожидается его проверки.
   * @param module ECM (sample_config.csv по ссылке "Sample file") или TCM (сгенерированный CSV).
   */
  async attachConfigFile(module: ExtendedConfigModule): Promise<void> {
    const file =
      module === 'ECM'
        ? await this.saveSampleFile()
        : { name: data.files.TCM, mimeType: 'text/csv', buffer: Buffer.from(data.tcmCsv) };
    const validated = this.startSlowApiWait('POST', switchData.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, `файл ${file.name} принят стендом`);
    await this.waitFor(this.wizardStep.locator('app-file-uploader app-single-file'));
  }

  /**
   * Проходит шаги 3–6: имя конфигурации, "Link Cal IDs" без выбора, комментарии, release notes, "Create".
   * @param module ECM или TCM.
   * @returns Ответ стенда на создание и идентификатор конфигурации.
   */
  async submitConfigCreation(module: ExtendedConfigModule): Promise<{ ok: boolean; id: number }> {
    const { titles } = switchData.configWizard;
    await this.submitNext(titles.name);
    await this.fill(
      this.wizardStep.locator('input[formcontrolname="name"]'),
      this.configNames[module],
    );
    await this.submitNext(titles.calIds);
    await this.submitNext(titles.comments);
    await this.submitNext(titles.notes);
    const notesShownAt = await this.page.evaluate(() => performance.now());
    const created = this.startSlowApiWait('POST', data.api.configurations);
    await this.waitForClickDelay(notesShownAt);
    await this.click(
      this.wizardStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(switchData.buttons.create) }),
    );
    const response = await created();
    const id = ((await response.json()) as { id: number }).id;
    if (response.ok()) this.createdIds.set(module, id);
    await test.step(`Дождаться страницы конфигурации [ид=${id}]`, () =>
      this.page.waitForURL(data.configPage.buildUrl(id), {
        timeout: switchData.slowResponseTimeoutMs,
      }));
    return { ok: response.ok(), id };
  }

  /**
   * Открывает "Configurations" ссылкой бокового меню и дожидается загрузки списка.
   */
  async openConfigurationsFromSidebar(): Promise<void> {
    const listed = this.trackListResponse(data.api.configurations);
    await this.click(this.page.locator(data.list.sidebarLink));
    await this.waitForListLoaded(data.api.configurations, listed);
  }

  /**
   * Cleanup: удаляет только конфигурации, созданные этим прогоном, по идентификаторам из ответов на "Create"
   * (страница конфигурации → 3dot → "Delete" → подтверждение).
   */
  async deleteCaseConfigs(): Promise<void> {
    if (!this.loggedIn) return;
    const ids = [...new Set(this.createdIds.values())];
    this.createdIds.clear();
    for (const id of ids) await this.deleteOwnConfigById(id);
  }

  /**
   * Шаги одного модуля: "Add configuration" → Extended → модуль → "Next" → файл, имя, "Create".
   * @param module ECM или TCM.
   * @param expected Пункты Expected results этого прохода.
   * @param createdResult Текст пункта о создании конфигурации для итоговой проверки.
   */
  async checkExtendedConfigCreated(
    module: ExtendedConfigModule,
    expected: WizardExpectations,
    createdResult: string,
  ): Promise<void> {
    // Шаг "Add configuration" — окно "1. SELECT TYPE AND MODULE".
    await this.openAddConfiguration();
    await this.checkShownText(
      this.wizardTitle,
      data.wizardTitles.selectTypeAndModule,
      'заголовок окна',
      expected.wizard,
    );

    // Шаг "EXTENDED DEFAULT CONFIGURATION" — вариант выбран.
    const type = this.getRadio(data.typeOption);
    await this.selectRadio(data.typeOption);
    await this.checkShownText(
      type.locator('label .text'),
      data.typeLabel,
      'подпись варианта',
      expected.type,
    );
    await this.checkCheckbox(type.locator('input[type="radio"]'), {}, expected.type);
    await this.checkClass(type.locator('.dot'), data.checkedDotClass, expected.type);

    // Шаг выбора модуля — модуль выбран, второй модуль не выбран.
    const suffix = `module-${module.toLowerCase()}`;
    const other = this.getRadio(`module-${module === 'ECM' ? 'tcm' : 'ecm'}`);
    await this.selectRadio(suffix);
    const radio = this.getRadio(suffix);
    await this.checkShownText(
      radio.locator('label .text'),
      module,
      'подпись модуля',
      expected.module,
    );
    await this.checkCheckbox(radio.locator('input[type="radio"]'), {}, expected.module);
    await this.checkClass(radio.locator('.dot'), data.checkedDotClass, expected.module);
    await this.checkCheckbox(other.locator('input[type="radio"]'), { not: true }, expected.module);

    // Шаг "Next" — шаг "2. UPLOAD CONFIGURATION FILE".
    await this.submitNext(switchData.configWizard.titles.upload);
    await this.checkShownText(
      this.wizardTitle,
      data.wizardTitles.upload,
      'заголовок шага',
      expected.upload,
    );

    // Шаг загрузки файла, имени и "Create" — конфигурация создана, открыта её страница.
    await this.attachConfigFile(module);
    const { ok, id } = await this.submitConfigCreation(module);
    await this.checkEqual(ok, true, `конфигурация ${module} создана`, expected.created);
    await this.checkElementCount(this.anyWizardStep, 0, expected.created);
    await this.checkUrl(this.page, data.configPage.buildUrl(id), {}, expected.created);
    await this.checkTitle(this.page, data.configPage.title, undefined, expected.created);
    await this.checkText(
      this.lastCrumb,
      data.buildExactPattern(this.configNames[module]),
      expected.created,
    );
    const filePair = this.getInfoPair(data.configPage.fileLabel);
    await this.checkTextContains(filePair, module, expected.created);
    await this.checkTextContains(filePair, data.files[module], expected.created);
    await this.checkText(
      this.getInfoPair(data.configPage.typeLabel),
      new RegExp(`^\\s*${data.configPage.typeLabel}\\s*${data.configPage.typeValue}\\s*$`, 'i'),
      createdResult,
    );
  }

  /**
   * Сценарий AA-900654-001: Extended ECM (1.1–5.1) → "Configurations" (6.1) → Extended TCM (7.1–11.1).
   * @param fixtures Страница "Configurations" техника A и текст пункта 11.1.
   */
  static async checkExtendedConfigsCreated({
    extendedConfigCreationPage: page,
    expectedResult,
  }: ExtendedConfigCreationFixtures): Promise<void> {
    // Шаги 1–5: Extended ECM — пункты 1.1, 2.1, 3.1, 4.1, 5.1.
    await page.checkExtendedConfigCreated('ECM', data.expected.ECM, data.expected.ECM.created);

    // Шаг 6: "Configurations" в боковом меню — 6.1 список конфигураций.
    await page.openConfigurationsFromSidebar();
    await page.checkUrl(page.page, data.list.url, {}, data.expected.list);
    await page.checkTitle(page.page, data.list.title, undefined, data.expected.list);
    await page.checkVisibility(page.addConfigurationButton, data.expected.list);
    await page.checkVisibility(page.page.locator(data.list.row).first(), data.expected.list);

    // Шаги 7–11: Extended TCM — пункты 7.1, 8.1, 9.1, 10.1, 11.1.
    await page.checkExtendedConfigCreated('TCM', data.expected.TCM, expectedResult);
  }
}

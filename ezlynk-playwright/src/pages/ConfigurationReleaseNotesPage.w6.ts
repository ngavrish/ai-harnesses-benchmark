import { test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { CONFIGURATION_RELEASE_NOTES as data } from '../testdata/configurationReleaseNotes.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6-1.js';

type ConfigurationReleaseNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationReleaseNotesFixtures.w6.js').test>[2]
>[0];

/**
 * Блок "RELEASE NOTES" вкладки "MAIN INFO" своей custom-конфигурации техника A (AA-900640-001):
 * редактирование текста в окне "RELEASE NOTES". Preconditions создают свою Custom ECM-конфигурацию
 * визардом "Add configuration" и задают исходный текст; Cleanup возвращает его и удаляет
 * конфигурацию по id через UI.
 */
export class ConfigurationReleaseNotesPage extends ConfigurationCreationPage {
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации из ответа на "Create" (для Cleanup). */
  private customConfigId: number | undefined;
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Общее число конфигураций техника по ответу списка, который запросило приложение. */
  private totalCount = 0;
  /** Адрес вкладки "MAIN INFO" своей конфигурации (для Cleanup). */
  private mainInfoAddress: string | undefined;
  /** Исходный текст блока, записанный перед шагом 1. */
  private originalNotes: string | undefined;
  /** Текст в блоке менялся шагами кейса — Cleanup должен вернуть исходный. */
  private notesChanged = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   */
  constructor(
    page: Page,
    private readonly attempt: number,
  ) {
    super(page);
    this.customConfigName = data.buildCustomConfigName(attempt);
  }

  /**
   * Находит панель страницы конфигурации по заголовку.
   * @param title Заголовок панели.
   * @returns Локатор панели.
   */
  findPanel(title: RegExp): Locator {
    return this.page.locator(data.selectors.panel).filter({
      has: this.page.locator(data.selectors.panelHeader, { hasText: title }),
    });
  }

  /**
   * Находит блок "RELEASE NOTES".
   * @returns Локатор блока.
   */
  get notesPanel(): Locator {
    return this.findPanel(data.panelTitle);
  }

  /**
   * Находит текст строки блока "RELEASE NOTES".
   * @returns Локатор текста строки.
   */
  get rowText(): Locator {
    return this.notesPanel.locator(data.selectors.row).locator(data.selectors.rowText);
  }

  /**
   * Находит окно "RELEASE NOTES".
   * @returns Локатор окна.
   */
  get notesModal(): Locator {
    return this.page.locator(data.selectors.modal);
  }

  /**
   * Находит поле заметки в окне.
   * @returns Локатор поля.
   */
  get notesField(): Locator {
    return this.notesModal.locator(data.selectors.field);
  }

  /**
   * Находит загруженные строки таблицы конфигураций.
   * @returns Локатор строк таблицы.
   */
  get rows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку таблицы конфигураций по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.rows.filter({
      has: this.page.locator('.name-cell-title', { hasText: data.buildExactPattern(name) }),
    });
  }

  /**
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.wizardStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: data.buildExactPattern(data.configWizard.calId),
      }),
    });
  }

  /**
   * Подписывается на ответ GET списка конфигураций с заданным смещением, который запросит приложение.
   * @param skip Смещение страницы списка.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackConfigurationsPage(skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string): () => Promise<Response> {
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
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.configStepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      ));
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.getFooterButton('_next'));
    await this.checkText(this.wizardTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Сохраняет sample_config.csv по ссылке "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
    const { sampleFileName } = data.configWizard;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.wizardStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться файла [имя=${sampleFileName}]`, () => pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    await download.delete();
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию визардом "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из ответа на "Create".
   */
  async createCustomConfig(): Promise<void> {
    const { titles, buttons } = data.configWizard;
    const listed = this.startAppResponseWait('GET', data.api.configurations);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getConfigRadio('type-custom'));
    await this.recordConfigStepShown();
    await this.click(this.getConfigRadio('type-custom'));
    await this.click(this.getConfigRadio('module-ecm'));
    await this.submitConfigStep(titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startAppResponseWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await this.checkEqual((await validated()).ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.wizardStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(titles.name);
    await this.fill(
      this.wizardStep.locator('input[formcontrolname="name"]'),
      this.customConfigName,
    );
    await this.submitConfigStep(titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(titles.comments);
    await this.submitConfigStep(titles.notes);
    const created = this.startAppResponseWait('POST', data.api.configurations);
    await this.waitForClickDelay();
    await this.click(
      this.wizardStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'своя Custom ECM-конфигурация создана');
    const id = ((await response.json()) as { id: number }).id;
    this.customConfigId = id;
    const infoPath = data.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${infoPath}]`, () =>
      this.page.waitForURL((url) => url.pathname === infoPath, {
        timeout: data.slowResponseTimeoutMs,
      }));
  }

  /**
   * Открывает список "Configurations" и запоминает общее число записей из ответа, который запросило
   * само приложение.
   */
  async openConfigurationsList(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
  }

  /**
   * Догружает список прокруткой, пока строка с именем не появится или не загрузятся все записи.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  async scrollToConfiguration(name: string): Promise<Locator> {
    const row = this.findRow(name);
    await test.step(`Прокрутить список до конфигурации [имя=${name}]`, async () => {
      let loaded = await this.rows.count();
      while ((await row.count()) === 0 && loaded < this.totalCount) {
        const nextPage = this.trackConfigurationsPage(loaded);
        await this.rows.last().scrollIntoViewIfNeeded();
        await nextPage;
        await this.rows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.rows.count();
      }
      await row.first().scrollIntoViewIfNeeded();
    });
    return row;
  }

  /**
   * Открывает вкладку "MAIN INFO" конфигурации: строка в списке (прокрутка с догрузкой) → клик по
   * имени → вкладка.
   * @param name Имя конфигурации.
   */
  async openMainInfo(name: string): Promise<void> {
    await this.openConfigurationsList();
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator('.name-cell-title'));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl));
    await this.waitFor(
      this.page.locator(data.selectors.lastCrumb).filter({ hasText: data.buildExactPattern(name) }),
    );
    await this.click(this.page.locator(data.selectors.tab).filter({ hasText: data.mainInfoTab }));
    await test.step(`Дождаться вкладки MAIN INFO [имя=${name}]`, () =>
      this.page.waitForURL(data.mainInfoUrl));
  }

  /**
   * Preconditions: сначала открывает форму входа (первая загрузка стенда бывает дольше 30 с), затем
   * входит техником A и создаёт свою Custom ECM-конфигурацию.
   */
  override async prepareCase(): Promise<void> {
    await this.openRoute('/');
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createCustomConfig();
  }

  /**
   * Preconditions: открывает "MAIN INFO" своей конфигурации, задаёт исходный текст Release notes
   * и записывает текст блока перед шагом 1.
   */
  async openOwnMainInfo(): Promise<void> {
    await this.openMainInfo(this.customConfigName);
    await this.waitFor(this.notesPanel.locator(data.selectors.row));
    this.mainInfoAddress = this.page.url();
    await this.replaceNotes(data.buildOriginalNotes(this.attempt));
    this.originalNotes =
      await test.step(`Прочитать исходный текст Release notes [имя=${this.customConfigName}]`, () =>
        this.rowText.innerText());
  }

  /**
   * Нажимает строку в блоке "RELEASE NOTES" и дожидается окна.
   */
  async openNotesModal(): Promise<void> {
    await this.click(this.notesPanel.locator(data.selectors.row).first());
    await this.waitFor(this.notesModal.locator(data.selectors.modalTitle));
  }

  /**
   * Нажимает кнопку "Edit" в окне "RELEASE NOTES".
   */
  async clickEditNotes(): Promise<void> {
    await this.click(this.notesModal.locator(data.selectors.editButton));
    await this.waitFor(this.notesField);
  }

  /**
   * Заменяет текст в поле заметки.
   * @param text Новый текст.
   */
  async fillNotes(text: string): Promise<void> {
    await this.fill(this.notesField, text);
  }

  /**
   * Нажимает "Save" и дожидается ответа сохранения, который отправило приложение, и закрытия окна.
   */
  async saveNotes(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === data.api.saveMethod &&
        data.api.notesPath.test(new URL(response.url()).pathname),
      { timeout: data.saveTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.notesModal.locator(data.selectors.saveButton));
    await test.step(`Дождаться сохранения Release notes [имя=${this.customConfigName}]`, async () => {
      const response = await saved;
      await this.checkEqual(response.ok(), true, 'Release notes сохранены');
    });
    // После "Save" окно возвращается в режим просмотра — закрываем его крестиком;
    // хост окна остаётся в DOM скрытым, поэтому ждём скрытия заголовка.
    await this.waitFor(this.notesModal.locator(data.selectors.editButton));
    await this.click(this.notesModal.locator(data.selectors.closeButton));
    await this.waitFor(this.notesModal.locator(data.selectors.modalTitle), 'hidden');
  }

  /**
   * Строка → "Edit" → новый текст → "Save" (подготовка и Cleanup).
   * @param text Новый текст.
   */
  async replaceNotes(text: string): Promise<void> {
    await this.openNotesModal();
    await this.clickEditNotes();
    await this.fillNotes(text);
    await this.saveNotes();
  }

  /**
   * Cleanup: возвращает исходный текст Release notes (только если шаги кейса его меняли).
   */
  async restoreNotes(): Promise<void> {
    const address = this.mainInfoAddress;
    const original = this.originalNotes;
    if (!this.notesChanged || address === undefined || original === undefined) return;
    await this.openRoute(new URL(address).pathname);
    await test.step(`Дождаться вкладки MAIN INFO [имя=${this.customConfigName}]`, () =>
      this.page.waitForURL(data.mainInfoUrl));
    await this.waitFor(this.rowText);
    await this.replaceNotes(original);
    this.notesChanged = false;
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации, созданной этим прогоном.
   */
  async deleteOwnConfigById(id: number): Promise<void> {
    const deleteText = data.buildExactPattern(data.configWizard.buttons.delete);
    const loaded = this.startAppResponseWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.page.locator('app-context-menu-item').filter({ hasText: deleteText }));
    const deleted = this.startAppResponseWait('DELETE', data.api.buildConfig(id));
    await this.click(
      this.page.locator('app-delete-modal app-button').filter({ hasText: deleteText }),
    );
    await this.checkEqual((await deleted()).ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона) по id через UI.
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.deleteOwnConfigById(id);
    this.customConfigId = undefined;
  }

  /**
   * Сценарий AA-900640-001: окно "RELEASE NOTES" (1.1), "Edit" (2.1), новый текст (3.1) и
   * сохранение (4.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 4.1.
   */
  static async checkReleaseNotesEdited({
    configurationReleaseNotesPage: page,
    expectedResult,
  }: ConfigurationReleaseNotesFixtures): Promise<void> {
    const original = page.originalNotes ?? '';
    // Шаг 1: строка блока — 1.1 окно с текущим текстом и кнопкой "Edit".
    await page.openNotesModal();
    await page.checkText(
      page.notesModal.locator(data.selectors.modalTitle),
      data.modalTitle,
      data.steps.modalTitle,
    );
    await page.checkText(
      page.notesModal.locator(data.selectors.modalText),
      original,
      data.steps.modalText,
    );
    await page.checkText(
      page.notesModal.locator(data.selectors.editButton),
      /^\s*Edit\s*$/,
      data.steps.editButton,
    );
    // Шаг 2: "Edit" — 2.1 текст доступен для редактирования.
    await page.clickEditNotes();
    await page.checkEditable(page.notesField, {}, data.steps.editable);
    // Шаг 3: заменить текст — 3.1 поле содержит новый текст.
    await page.fillNotes(data.editedText);
    page.notesChanged = true;
    await page.checkValue(page.notesField, data.editedText, data.steps.editedValue);
    // Шаг 4: сохранить — 4.1 блок показывает новый текст.
    await page.saveNotes();
    await page.checkText(page.rowText, data.editedText, expectedResult);
  }
}

import { expect, test, type Locator } from '@playwright/test';
import { z } from 'zod';
import { type ArchiveFile } from '../testdata/cloudPidsPublicCorruptArchive.js';
import type { ManyFilesArchive } from '../testdata/cloudPidsPublicFileCountError.w5.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_FILE_COUNT_ERROR as data } from '../testdata/cloudPidsRestrictedEditFileCountError.w5-1.js';
import { CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR as addData } from '../testdata/cloudPidsRestrictedFileCountError.w5-1.js';
import { CloudPidsRestrictedFileCountErrorPage } from './CloudPidsRestrictedFileCountErrorPage.w5-1.js';

type CloudPidsRestrictedEditFileCountErrorFixtures = Parameters<
  Parameters<
    typeof import('../testdata/cloudPidsRestrictedEditFileCountErrorFixtures.w5-1.js').test
  >[2]
>[0];

/** Запись списка restricted-конфигураций. */
const RECORD_SCHEMA = z.object({
  id: z.number().int(),
  name: z.string(),
  inProcessing: z.boolean().nullable().optional(),
});

/** Ответ списка restricted-конфигураций. */
const LIST_SCHEMA = z.object({ records: z.array(RECORD_SCHEMA) });

/** Запись restricted-конфигурации. */
type RestrictedRecord = z.infer<typeof RECORD_SCHEMA>;

/**
 * Визард "1. EDIT RESTRICTED CONFIGURATION" вкладки "RESTRICTED" раздела
 * "Cloud-Based Data For Mobile Apps": ограничение числа файлов в новом архиве конфигурации.
 * Вход администратора, локаторы визарда и выбор архива — из CloudPidsRestrictedFileCountErrorPage.
 */
export class CloudPidsRestrictedEditFileCountErrorPage extends CloudPidsRestrictedFileCountErrorPage {
  /** Тестовый архив кейса "AA-901288-004.7z": имя с меткой прогона фиксируется на весь тест. */
  override readonly archive: ManyFilesArchive = data.createTestFile();

  /** Идентификатор собственной тестовой конфигурации (0 — ещё не создана). */
  private configurationId = 0;

  /** Создана ли этим прогоном собственная тестовая конфигурация (удаляется в Cleanup). */
  private isCreated = false;

  /**
   * Находит окно подтверждения удаления "Confirm configuration removal".
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит пункт "Edit" открытого контекстного меню строки.
   * @returns Локатор пункта меню.
   */
  get editMenuItem(): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: data.texts.edit });
  }

  /**
   * Находит поле "VERSION" визарда (в окне редактирования недоступно).
   * @returns Локатор поля.
   */
  get versionInput(): Locator {
    return this.fileStep.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит кнопку "Save" окна "2. EDIT CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Находит строку конфигурации в таблице по точному названию.
   * @param name Название конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Открывает вкладку "RESTRICTED" с новыми версиями сверху (конфигурации в обработке — самые
   * новые) и читает записи из ответа, который приложение получило при открытии вкладки.
   * @returns Записи первой порции списка.
   */
  async readShownRecords(): Promise<RestrictedRecord[]> {
    const list = this.waitForApi(data.api.restricted);
    await this.openStandPage(`${addData.routes.restrictedTab}${data.routes.newestFirst}`);
    const response = await this.waitForApiResponse(list, data.api.restricted);
    if (!response.ok()) throw new Error(`GET ${data.api.restricted}: HTTP ${response.status()}`);
    return LIST_SCHEMA.parse(await response.json()).records;
  }

  /**
   * Ждёт, пока на вкладке "RESTRICTED" не останется конфигураций в обработке: вкладка
   * открывается заново, как пользователь обновляет страницу.
   * @param scope Описание конфигураций для отчёта.
   */
  async waitForProcessingFinished(scope: string): Promise<void> {
    await test.step(`Дождаться завершения обработки [конфигурации=${scope}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readShownRecords())
              .filter((record) => record.inProcessing === true)
              .map((record) => record.name),
          {
            message: `Restricted-конфигурации в обработке (${scope})`,
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /** Открывает вкладку "RESTRICTED" и ждёт списка и кнопки "Add configuration". */
  async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(data.api.restricted);
    await this.openStandPage(addData.routes.restrictedTab);
    await this.waitForApiResponse(list, data.api.restricted);
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
  }

  /**
   * Выбирает действительный архив в поле "CONFIGURATION FILE" и ждёт успешной предзагрузки.
   * @param file Архив.
   */
  async attachValidArchive(file: ArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(addData.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    const response = await this.waitForApiResponse(preUpload, addData.api.preUpload);
    if (!response.ok()) throw new Error(`POST ${addData.api.preUpload}: HTTP ${response.status()}`);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Нажимает "Continue" окна 1 визарда создания до перехода к окну 2 (ранний клик app-button
   * стенд молча игнорирует).
   */
  async submitCreateFileStep(): Promise<void> {
    await this.waitForClickDelay();
    await test.step(`Нажать кнопку до перехода к окну 2 [локатор=${this.continueButton}]`, () =>
      expect(async () => {
        if (!(await this.submitButton.isVisible())) await this.click(this.continueButton);
        await expect(this.submitButton).toBeVisible({ timeout: data.continueWaitMs });
      }).toPass({ timeout: data.continueTimeoutMs }));
  }

  /**
   * Создаёт собственную тестовую конфигурацию визардом "Add configuration" и запоминает её
   * идентификатор.
   */
  async createCaseConfiguration(): Promise<void> {
    const name = data.formatConfigurationName();
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.selectFileLink);
    await this.attachValidArchive(data.createBaseFile());
    await this.fill(this.configurationNameInput, name);
    await this.submitCreateFileStep();
    const created = this.waitForApi(data.api.restricted, 'POST');
    // После создания приложение само загружает список заново: id берётся из этого ответа.
    const listed = this.page.waitForResponse(
      async (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === data.api.restricted &&
        response.ok() &&
        LIST_SCHEMA.safeParse(await response.json().catch(() => null)).data?.records.some(
          (record) => record.name === name,
        ) === true,
      { timeout: data.processingWaitMs },
    );
    listed.catch(() => undefined);
    await this.click(this.submitButton);
    const response = await this.waitForApiResponse(created, data.api.restricted);
    if (!response.ok()) throw new Error(`POST ${data.api.restricted}: HTTP ${response.status()}`);
    this.isCreated = true;
    const list = await this.waitForApiResponse(listed, data.api.restricted);
    const record = LIST_SCHEMA.parse(await list.json()).records.find((item) => item.name === name);
    if (!record) throw new Error(`Нет конфигурации ${name} в списке`);
    this.configurationId = record.id;
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Находит строку конфигурации поиском по имени (список подгружается порциями).
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  async findRowBySearch(name: string): Promise<Locator> {
    const list = this.waitForApi(data.api.restricted);
    await this.fill(this.searchInput, name);
    await this.waitForApiResponse(list, data.api.restricted);
    const row = this.findRow(name);
    await this.waitFor(row);
    return row;
  }

  /**
   * Открывает окно "1. EDIT RESTRICTED CONFIGURATION" собственной конфигурации: 3dot → "Edit".
   */
  async openCaseConfigurationEdit(): Promise<void> {
    const name = data.formatConfigurationName();
    const row = await this.findRowBySearch(name);
    const details = this.waitForApi(`${data.api.restricted}/${this.configurationId}`);
    await this.click(row.locator('app-context-menu'));
    await this.click(this.editMenuItem);
    const response = await this.waitForApiResponse(details, data.api.restricted);
    if (!response.ok()) throw new Error(`GET конфигурация ${name}: HTTP ${response.status()}`);
    await this.waitFor(this.versionInput);
    await this.waitFor(this.selectFileLink);
    await this.waitFor(this.fileInput, 'attached');
  }

  /**
   * Preconditions: вход администратором, собственная тестовая Restricted-конфигурация (создаётся
   * и обрабатывается), стартовая страница — окно "1. EDIT RESTRICTED CONFIGURATION" этой
   * конфигурации.
   */
  async prepareEditCase(): Promise<void> {
    await this.logIn();
    // Блокировка обработки общая для стенда: создание ждёт окончания чужой обработки.
    await this.waitForProcessingFinished('все');
    await this.openRestrictedTab();
    await this.createCaseConfiguration();
    await this.waitForProcessingFinished(data.formatConfigurationName());
    await this.openRestrictedTab();
    await this.openCaseConfigurationEdit();
  }

  /**
   * Удаляет собственную конфигурацию этого прогона через UI: 3dot → "Delete" → "Delete".
   * Пока на стенде идёт обработка любой конфигурации, стенд отвечает на удаление ошибкой —
   * тогда вкладка открывается заново и удаление повторяется. Чужие конфигурации не трогаются.
   */
  async deleteOwnConfiguration(): Promise<void> {
    if (!this.isCreated) return;
    const name = data.formatConfigurationName();
    await this.waitForProcessingFinished(name);
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}, id=${this.configurationId}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        const list = this.waitForApi(data.api.restricted);
        await this.fill(this.searchInput, name);
        await this.waitForApiResponse(list, data.api.restricted);
        const row = this.findRow(name);
        if ((await row.count()) === 0) return;
        await this.click(row.locator('app-context-menu'));
        await this.click(
          this.page
            .locator('app-context-menu.open app-context-menu-item')
            .filter({ hasText: data.texts.delete }),
        );
        const removal = this.waitForApi(data.api.restricted, 'DELETE');
        await this.click(
          this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
        );
        const response = await this.waitForApiResponse(removal, data.api.restricted);
        if (!response.ok()) throw new Error(`Удаление ${name}: HTTP ${response.status()}`);
        await this.waitFor(row, 'detached');
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
    this.isCreated = false;
  }

  /** Cleanup: закрывает визард без сохранения и удаляет собственную тестовую конфигурацию. */
  async cleanEditCase(): Promise<void> {
    try {
      await this.closeWizard();
    } finally {
      await this.deleteOwnConfiguration();
    }
  }

  /**
   * Сценарий AA-901288-004: архив с 1 300 001 файлом в окне "1. EDIT RESTRICTED CONFIGURATION".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkEditTooManyFilesRejected({
    cloudPidsRestrictedEditFileCountErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditFileCountErrorFixtures): Promise<void> {
    // Шаг 1: загрузить в окне "1. EDIT RESTRICTED CONFIGURATION" архив с 1 300 001 файлом.
    await page.attachManyFilesArchive();
    // 1.1: в поле загрузки — ошибка числа файлов (подсказка значка ошибки у выбранного файла).
    await page.checkVisibility(page.errorIconImage, data.expected11);
    await page.hover(page.errorIconImage);
    await page.checkVisibility(page.uploadErrorText, data.expected11);
    await page.checkText(page.uploadErrorText, addData.fileCountError, data.expected11);
    // 1.2: файл не принят — предзагрузка отклонена, имя конфигурации не заменено, после
    // "Continue" визард остаётся в окне 1: окно деталей с кнопкой "Save" не открыто.
    await page.checkEqual(
      page.preUploadStatus >= 400,
      true,
      `1.2 Предзагрузка архива отклонена стендом [статус=${page.preUploadStatus}]`,
      data.expected12,
    );
    await page.checkValue(
      page.configurationNameInput,
      data.formatConfigurationName(),
      data.expected12,
    );
    await page.submitFileStep();
    await page.checkVisibility(
      [page.findSelectedFile(page.archive.name), page.errorIconImage],
      data.expected12,
    );
    await page.checkClass(page.detailsStep, addData.hiddenStepClass, data.expected12);
    await page.checkEqual(
      await page.saveButton.isVisible(),
      false,
      '1.2 Кнопка "Save" окна деталей недоступна',
      expectedResult,
    );
  }
}

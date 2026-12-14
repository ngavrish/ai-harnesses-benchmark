import { expect, test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_EDIT_BUSY as data } from '../testdata/cloudPidsRestrictedEditBusy.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.js';
import { CloudPidsRestrictedDownloadDeletePage } from './CloudPidsRestrictedDownloadDeletePage.js';

type CloudPidsRestrictedEditBusyFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditBusyFixtures.js').test>[2]
>[0];

/** Поля Restricted-конфигурации из API (окно Edit). */
type RestrictedDetails = {
  id: number;
  name: string;
  archiveFileName: string;
  privateComments: string | null;
  availableToItems: unknown[];
};

/** Интервал опроса API при ожидании окончания обработки, мс. */
const POLL_INTERVAL_MS = 2_000;

/** Дедлайн ожидания обработки перед удалением конфигурации, мс. */
const DELETE_WAIT_MS = 180_000;

/**
 * Вкладка "RESTRICTED" в сессии администратора: Edit тестовой конфигурации, пока применяется
 * другая (крупная) конфигурация, и окно "Configuration cannot be applied".
 */
export class CloudPidsRestrictedEditBusyPage extends CloudPidsRestrictedDownloadDeletePage {
  /**
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит строку тестовой конфигурации.
   * @returns Локатор строки.
   */
  get testRow(): Locator {
    return this.getRowByName(data.formatTestConfigurationName());
  }

  /**
   * Находит заголовок всплывающего информационного окна.
   * @returns Локатор заголовка.
   */
  get infoModalTitle(): Locator {
    return this.infoModal.locator('app-modal-title .title');
  }

  /**
   * Находит первое окно мастера ("CONFIGURATION FILE", "CONFIGURATION NAME").
   * @returns Локатор шага.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Ищет конфигурацию по имени через API.
   * @param name Имя конфигурации.
   * @returns Идентификатор и признак обработки или undefined.
   */
  async findRecord(name: string): Promise<{ id: number; inProcessing: boolean } | undefined> {
    const record = (await this.readRecords()).find((item) => item.name === name);
    return record && { id: record.id, inProcessing: record.inProcessing === true };
  }

  /**
   * Читает поля конфигурации через API (тот же запрос, что при открытии Edit).
   * @param id Идентификатор конфигурации.
   * @returns Поля конфигурации.
   */
  readDetails(id: number): Promise<RestrictedDetails> {
    const path = `${data.api.restricted}/${id}`;
    return test.step(`Прочитать поля конфигурации [путь=${path}]`, async () => {
      const response = await this.page.request.get(this.formatUrl(path));
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as RestrictedDetails;
    });
  }

  /**
   * Сравнивает поля тестовой конфигурации с зафиксированными.
   * @param details Поля конфигурации.
   * @returns true, если поля совпадают.
   */
  hasFixedFields(details: RestrictedDetails): boolean {
    const name = data.formatTestConfigurationName();
    return (
      details.name === name &&
      details.archiveFileName === name &&
      (details.privateComments ?? '') === data.testPrivateComments &&
      details.availableToItems.length === 0
    );
  }

  /**
   * Удаляет конфигурации с заданным именем, дожидаясь, пока стенд разрешит удаление
   * (во время обработки любой конфигурации DELETE отвечает 405).
   * @param name Имя конфигурации.
   */
  async deleteWhenIdle(name: string): Promise<void> {
    const record = await this.findRecord(name);
    if (!record) return;
    // Во время обработки любой конфигурации стенд отвечает на удаление 405: удаление повторяется.
    await test.step(`Дождаться удаления конфигурации [имя=${name}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        await this.deleteConfigurationRow(name);
      }).toPass({ timeout: DELETE_WAIT_MS, intervals: [POLL_INTERVAL_MS] }));
  }

  /**
   * Находит строку конфигурации поиском по имени (список подгружается порциями).
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  async findRowBySearch(name: string): Promise<Locator> {
    const list = this.waitForApi(data.api.restricted);
    await this.fill(this.searchInput, name);
    await this.waitForOkResponse(list, `GET поиск ${name}`);
    const row = this.getRowByName(name);
    await this.waitFor(row);
    return row;
  }

  /**
   * Открывает окно "1. EDIT RESTRICTED CONFIGURATION" через меню 3dot строки.
   * @param row Строка конфигурации.
   * @param id Идентификатор конфигурации.
   */
  async openEdit(row: Locator, id: number): Promise<void> {
    const details = this.waitForApi(`${data.api.restricted}/${id}`);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.texts.edit));
    await this.waitForOkResponse(details, `GET конфигурация ${id}`);
    await this.waitFor(this.fileStep.locator('input[formcontrolname=configurationName]'));
  }

  /**
   * Загружает архив в поле "CONFIGURATION FILE" открытого мастера.
   * @param file Архив конфигурации.
   */
  async selectArchive(file: ArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}, байт=${file.buffer.length}]`, () =>
      this.fileStep.locator('input[type=file]').setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(
      this.wizard.locator(`app-single-file app-truncate-text-middle[title="${file.name}"]`),
    );
  }

  /**
   * Возвращает тестовой конфигурации зафиксированные поля через опцию "Edit" меню 3dot.
   * @param id Идентификатор тестовой конфигурации.
   */
  async restoreTestConfiguration(id: number): Promise<void> {
    const name = data.formatTestConfigurationName();
    await this.openRestrictedTab();
    await this.openEdit(await this.findRowBySearch(name), id);
    await this.selectArchive(data.buildTestArchive());
    await this.fill(this.fileStep.locator('input[formcontrolname=configurationName]'), name);
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    await this.fill(
      this.detailsStep.locator('textarea[formcontrolname=privateComments]'),
      data.testPrivateComments,
    );
    const saved = this.waitForApi(`${data.api.restricted}/${id}`, 'PUT');
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.save }));
    await this.waitForOkResponse(saved, `PUT восстановление ${name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Готовит тестовую конфигурацию: создаёт при отсутствии, иначе возвращает зафиксированные поля.
   */
  async ensureTestConfiguration(): Promise<void> {
    const name = data.formatTestConfigurationName();
    const record = await this.findRecord(name);
    if (!record) {
      await this.createConfiguration(data.buildTestArchive());
      await this.waitForProcessingFinished();
    } else if (!this.hasFixedFields(await this.readDetails(record.id))) {
      await this.restoreTestConfiguration(record.id);
      await this.waitForProcessingFinished();
    }
    const created = await this.findRecord(name);
    const ready = created !== undefined && this.hasFixedFields(await this.readDetails(created.id));
    await test.step(`Проверить тестовую конфигурацию [имя=${name}, готово=${ready}]`, () => {
      if (!ready) throw new Error('Preconditions не выполнены: тестовая конфигурация не готова');
    });
  }

  /**
   * Preconditions: вход администратором, тестовая конфигурация с зафиксированными полями,
   * остатков крупной конфигурации нет, ни одна конфигурация не в обработке, вкладка RESTRICTED.
   */
  async prepareEditBusyCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.deleteWhenIdle(data.formatLargeConfigurationName());
    await this.waitForProcessingFinished();
    await this.ensureTestConfiguration();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
  }

  /**
   * Шаг 1: "Add configuration" → крупный архив → "Continue" → "Submit".
   */
  async addLargeConfiguration(): Promise<void> {
    const file = data.buildLargeArchive();
    await this.click(this.addConfigurationButton);
    await this.selectArchive(file);
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit }));
    await this.waitForOkResponse(created, `POST создание ${file.name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Шаг 2: в строке тестовой конфигурации 3dot → "Edit".
   */
  async openTestConfigurationEdit(): Promise<void> {
    const name = data.formatTestConfigurationName();
    const record = await this.findRecord(name);
    if (!record) throw new Error(`Нет тестовой конфигурации ${name}`);
    await this.openEdit(await this.findRowBySearch(name), record.id);
  }

  /**
   * Проверяет, что крупная конфигурация шага 1 ещё обрабатывается (условие шагов 2–3).
   */
  async checkLargeStillProcessing(): Promise<void> {
    const name = data.formatLargeConfigurationName();
    const processing = (await this.findRecord(name))?.inProcessing === true;
    await test.step(`Проверить обработку крупной конфигурации [имя=${name}, идёт=${processing}]`, () => {
      if (!processing)
        throw new Error(
          'Подготовка данных: обработка крупного архива завершилась до "Save" — увеличьте архив',
        );
    });
  }

  /**
   * Шаг 3: новый архив → "Continue" → "Save"; проверяет окно "Configuration cannot be applied"
   * (3.1).
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkSaveRejected(expectedResult: string): Promise<void> {
    await this.selectArchive(data.buildNewArchive());
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    await this.checkLargeStillProcessing();
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.save }));
    await this.checkText(this.infoModalTitle, data.texts.cannotApplyTitle, expectedResult);
  }

  /**
   * Cleanup: ждёт окончания применения, удаляет конфигурацию шага 1 и возвращает зафиксированные
   * поля тестовой конфигурации, если они изменились.
   */
  async cleanEditBusyCase(): Promise<void> {
    await this.deleteWhenIdle(data.formatLargeConfigurationName());
    const record = await this.findRecord(data.formatTestConfigurationName());
    if (record && !this.hasFixedFields(await this.readDetails(record.id))) {
      await this.waitForProcessingFinished();
      await this.restoreTestConfiguration(record.id);
    }
  }

  /**
   * Сценарий AA-901298-001: Edit тестовой конфигурации во время обработки крупной.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkEditWhileApplying({
    cloudPidsRestrictedEditBusyPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditBusyFixtures): Promise<void> {
    // Шаг 1.
    await page.addLargeConfiguration();
    // Шаг 2.
    await page.openTestConfigurationEdit();
    // Шаг 3: 3.1.
    await page.checkSaveRejected(expectedResult);
  }
}

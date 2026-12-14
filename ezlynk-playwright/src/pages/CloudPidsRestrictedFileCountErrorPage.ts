import { rm } from 'node:fs/promises';
import { expect, test, type Locator, type Response } from '@playwright/test';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import {
  CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR as data,
  createManyFilesSevenZipArchive,
} from '../testdata/cloudPidsRestrictedFileCountError.js';
import { isRunName } from '../testdata/runData.js';
import { CloudPidsRestrictedExtensionErrorPage } from './CloudPidsRestrictedExtensionErrorPage.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.js';

type CloudPidsRestrictedFileCountErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedFileCountErrorFixtures.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций. */
type RestrictedRecord = { id: number; name: string; inProcessing?: boolean };

/**
 * Визард "1. ADD RESTRICTED CONFIGURATION" вкладки "RESTRICTED": ограничение числа файлов
 * в архиве конфигурации (не больше 1 300 000).
 */
export class CloudPidsRestrictedFileCountErrorPage extends CloudPidsRestrictedExtensionErrorPage {
  /** Тестовый архив кейса: имя с меткой прогона фиксируется на весь тест. */
  private readonly archive = data.testFile;

  /** Путь к созданному тестовому архиву. */
  private archivePath = '';

  /** Название конфигурации, которое визард заполнил по имени файла. */
  private configurationName = '';

  /**
   * Находит выбранный тестовый архив в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  override get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${this.archive.name}"]`,
    );
  }

  /**
   * Находит кнопку "Submit" окна "2. SPECIFY CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Находит строку конфигурации в таблице вкладки по точному названию.
   * @param name Название конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path,
      { timeout: data.serverWaitMs },
    );
    // Если действие упадёт, ожидание ответа не должно стать необработанным отказом.
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Выполняет Preconditions: создаёт тестовый архив с 1 300 001 файлом, входит администратором,
   * открывает вкладку "RESTRICTED" и окно "1. ADD RESTRICTED CONFIGURATION".
   */
  override async prepareCase(): Promise<void> {
    await this.createTestArchive();
    await super.prepareCase();
  }

  /** Создаёт тестовый архив кейса в папке результатов теста. */
  async createTestArchive(): Promise<void> {
    const { name, fileCount } = this.archive;
    this.archivePath = test.info().outputPath(name);
    await test.step(`Выполнить создание тестового архива [файл=${name}, файлов=${fileCount}]`, () =>
      createManyFilesSevenZipArchive(this.archivePath, fileCount));
  }

  /** Cleanup подготовки: удаляет локальный тестовый архив. */
  async removeTestArchive(): Promise<void> {
    if (!this.archivePath) return;
    await test.step(`Очистить тестовый архив [файл=${this.archive.name}]`, () =>
      rm(this.archivePath, { force: true }));
  }

  /**
   * Шаг 1: выбирает архив через ссылку выбора файла поля "CONFIGURATION FILE", ждёт ответа
   * предзагрузки и запоминает название, которое визард заполнил по имени файла.
   */
  async attachManyFilesArchive(): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.serverWaitMs });
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${this.archive.name}]`, async () => {
      await (await chooser).setFiles(this.archivePath);
    });
    await this.waitFor(this.selectedFileName);
    await test.step(`Дождаться ответа API [запрос=${data.api.preUpload}]`, () => preUpload);
    this.configurationName = await this.configurationNameInput.inputValue();
  }

  /**
   * Если поле загрузки ещё не показало ошибку — нажимает "Continue", затем "Submit" в окне
   * "2. SPECIFY CONFIGURATION DETAILS" и ждёт ответа стенда на создание конфигурации
   * (решение заказчика: ошибка может появиться только после Submit).
   */
  async submitIfNoFieldError(): Promise<void> {
    if (await this.uploadError.errorTipIcon.isVisible()) return;
    await this.click(this.continueButton);
    await this.waitFor(this.submitButton);
    await this.checkTextContains(this.detailsStep, data.texts.addStep2);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.submitButton);
    await test.step(`Дождаться ответа API [метод=${data.methods.post}, запрос=${data.api.restricted}]`, () =>
      created);
  }

  /**
   * Проверяет ошибку числа файлов в поле загрузки: наводит указатель на иконку ошибки поля
   * и сверяет точный текст показанной подсказки.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkFileCountError(expectedResult: string): Promise<void> {
    const error = this.uploadError;
    await error.hover(error.errorTipIcon);
    await error.checkText(this.shownErrorTip, data.errorText, expectedResult);
  }

  /**
   * Находит restricted-конфигурации с префиксом кейса и меткой текущего прогона.
   * @returns Записи конфигураций.
   */
  async findRunRecords(): Promise<RestrictedRecord[]> {
    const path = `${data.api.search}${encodeURIComponent(data.namePrefix)}`;
    const records = await test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, ADMIN_CCPA_MENU.credentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { records: RestrictedRecord[] }).records;
    });
    return records.filter(
      ({ name }) => name.startsWith(data.namePrefix) && isRunName(name.replace(/\.7z$/iu, '')),
    );
  }

  /**
   * Находит названия конфигураций этого прогона на стенде.
   * @returns Названия конфигураций.
   */
  async findRunNames(): Promise<string[]> {
    return (await this.findRunRecords()).map(({ name }) => name);
  }

  /**
   * Cleanup: если стенд всё же создал конфигурацию этого прогона — дожидается окончания её
   * обработки и удаляет её через UI.
   */
  async deleteRunConfigurations(): Promise<void> {
    if (!this.configurationName) return;
    await test.step(`Дождаться завершения обработки [конфигурация=${this.configurationName}]`, () =>
      expect
        .poll(
          async () =>
            (await this.findRunRecords()).filter(({ inProcessing }) => inProcessing === true),
          { timeout: data.serverWaitMs },
        )
        .toEqual([]));
    const ids = (await this.findRunRecords()).map(({ id }) => id);
    if (ids.length === 0) return;
    await new CloudPidsRestrictedSortPage(this.page).deleteConfigurations(ids);
  }

  /**
   * Сценарий AA-901278-004: архив "AA-901278-004.7z" с 1 300 001 файлом в поле
   * "CONFIGURATION FILE" визарда создания Restricted-конфигурации.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkTooManyFilesRejected({
    cloudPidsRestrictedFileCountErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedFileCountErrorFixtures): Promise<void> {
    // Шаг 1: архив с 1 300 001 файлом в поле "CONFIGURATION FILE"; если ошибки ещё нет —
    // "Continue" и "Submit" (ошибка может появиться после Submit).
    await page.attachManyFilesArchive();
    await page.submitIfNoFieldError();
    // 1.1: ошибка числа файлов в поле загрузки.
    await page.checkFileCountError(data.expectedError);
    // 1.2: архив не принят — визард открыт на первом окне с ошибкой в поле, окно деталей скрыто,
    // конфигурация этого прогона не создана.
    await page.checkVisibility([page.fileStep, page.uploadError.errorTipIcon], data.expected);
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkElementCount(page.findRow(page.configurationName), 0, data.expected);
    await page.checkDeepEqual(
      await page.findRunNames(),
      [],
      '1.2 Конфигурации этого прогона на вкладке RESTRICTED',
      expectedResult,
    );
  }
}

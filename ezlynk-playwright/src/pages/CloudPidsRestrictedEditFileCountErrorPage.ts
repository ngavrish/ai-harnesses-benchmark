import { rm } from 'node:fs/promises';
import { test, type Locator, type Response } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_EDIT_FILE_COUNT_ERROR as data } from '../testdata/cloudPidsRestrictedEditFileCountError.js';
import { createManyFilesSevenZipArchive } from '../testdata/cloudPidsRestrictedFileCountError.js';
import { isRunName } from '../testdata/runData.js';
import { CloudPidsRestrictedEditExtensionErrorPage } from './CloudPidsRestrictedEditExtensionErrorPage.js';

type CloudPidsRestrictedEditFileCountErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditFileCountErrorFixtures.js').test>[2]
>[0];

/**
 * Вкладка "RESTRICTED" в сессии администратора: окно "1. EDIT RESTRICTED CONFIGURATION"
 * собственной тестовой конфигурации и ограничение числа файлов в архиве (не больше 1 300 000).
 */
export class CloudPidsRestrictedEditFileCountErrorPage extends CloudPidsRestrictedEditExtensionErrorPage {
  /** Тестовый архив кейса: имя с меткой прогона фиксируется на весь тест. */
  private readonly caseArchive = data.testFile;

  /** Путь к созданному тестовому архиву. */
  private archivePath = '';

  /** Идентификатор тестовой конфигурации, открытой в визарде. */
  private configurationId = 0;

  /**
   * Находит выбранный тестовый архив в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  override get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${this.caseArchive.name}"]`,
    );
  }

  /**
   * Находит кнопку "Save" окна "2. EDIT CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Ожидает ответ стенда с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForServer(path: string, method: string): Promise<Response> {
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
   * Удаляет тестовую конфигурацию текущего прогона (имя с меткой прогона), дождавшись,
   * пока стенд разрешит удаление.
   */
  override async deleteTestConfiguration(): Promise<void> {
    const name = data.formatTestConfigurationName();
    if (!isRunName(name.replace(/\.7z$/u, ''))) throw new Error(`Имя без метки прогона: ${name}`);
    await this.deleteWhenIdle(name);
  }

  /**
   * Preconditions: тестовый архив с 1 300 001 файлом, вход администратором, собственная тестовая
   * Restricted-конфигурация, вкладка "RESTRICTED", в строке конфигурации 3dot → "Edit"
   * (окно "1. EDIT RESTRICTED CONFIGURATION").
   */
  override async prepareCase(): Promise<void> {
    const name = data.formatTestConfigurationName();
    await this.createTestArchive();
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
    await this.createConfiguration(data.buildTestArchive());
    await this.waitForProcessingFinished();
    const record = await this.findRecord(name);
    if (!record) throw new Error(`Preconditions не выполнены: нет конфигурации ${name}`);
    this.configurationId = record.id;
    await this.openRestrictedTab();
    await this.openEdit(await this.findRowBySearch(name), record.id);
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.selectFileLink);
  }

  /** Создаёт тестовый архив кейса в папке результатов теста. */
  async createTestArchive(): Promise<void> {
    const { name, fileCount } = this.caseArchive;
    this.archivePath = test.info().outputPath(name);
    await test.step(`Выполнить создание тестового архива [файл=${name}, файлов=${fileCount}]`, () =>
      createManyFilesSevenZipArchive(this.archivePath, fileCount));
  }

  /** Cleanup подготовки: удаляет локальный тестовый архив. */
  async removeTestArchive(): Promise<void> {
    if (!this.archivePath) return;
    await test.step(`Очистить тестовый архив [файл=${this.caseArchive.name}]`, () =>
      rm(this.archivePath, { force: true }));
  }

  /**
   * Шаг 1: выбирает архив через ссылку выбора файла поля "CONFIGURATION FILE"
   * и ждёт ответа предзагрузки.
   */
  async attachManyFilesArchive(): Promise<void> {
    const preUpload = this.waitForServer(data.api.preUpload, 'POST');
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.serverWaitMs });
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${this.caseArchive.name}]`, async () => {
      await (await chooser).setFiles(this.archivePath);
    });
    await this.waitFor(this.selectedFileName);
    await test.step(`Дождаться ответа API [запрос=${data.api.preUpload}]`, () => preUpload);
  }

  /**
   * Если поле загрузки ещё не показало ошибку — нажимает "Continue", затем "Save" в окне
   * "2. EDIT CONFIGURATION DETAILS" и ждёт ответа стенда на сохранение
   * (решение заказчика: ошибка может появиться только после отправки визарда).
   */
  async submitIfNoFieldError(): Promise<void> {
    if (await this.uploadError.errorTipIcon.isVisible()) return;
    await this.click(this.continueButton);
    await this.waitFor(this.saveButton);
    await this.checkTextContains(this.detailsStep, data.texts.editStep2);
    const path = `${data.api.restricted}/${this.configurationId}`;
    const saved = this.waitForServer(path, data.methods.put);
    await this.click(this.saveButton);
    await test.step(`Дождаться ответа API [метод=${data.methods.put}, запрос=${path}]`, () =>
      saved);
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
   * Читает имя архива тестовой конфигурации на стенде.
   * @returns Имя архива конфигурации.
   */
  async readArchiveFileName(): Promise<string> {
    return (await this.readDetails(this.configurationId)).archiveFileName;
  }

  /**
   * Сценарий AA-901288-004: архив "AA-901288-004.7z" с 1 300 001 файлом в окне
   * "1. EDIT RESTRICTED CONFIGURATION".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkTooManyFilesRejected({
    cloudPidsRestrictedEditFileCountErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditFileCountErrorFixtures): Promise<void> {
    // Шаг 1: архив с 1 300 001 файлом в поле "CONFIGURATION FILE"; если ошибки ещё нет —
    // "Continue" и "Save" (ошибка может появиться после отправки визарда).
    await page.attachManyFilesArchive();
    await page.submitIfNoFieldError();
    // 1.1: ошибка числа файлов в поле загрузки.
    await page.checkFileCountError(data.expectedError);
    // 1.2: архив не принят — визард на первом окне с ошибкой в поле, окно деталей скрыто,
    // у тестовой конфигурации прежний архив.
    await page.checkVisibility([page.fileStep, page.uploadError.errorTipIcon], data.expected);
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkEqual(
      await page.readArchiveFileName(),
      data.formatTestConfigurationName(),
      '1.2 Архив тестовой конфигурации на стенде',
      expectedResult,
    );
  }
}

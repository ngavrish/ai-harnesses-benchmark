import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_EDIT_EXTENSION_ERROR as data } from '../testdata/cloudPidsRestrictedEditExtensionError.js';
import { isRunName } from '../testdata/runData.js';
import { CloudPidsRestrictedEditBusyPage } from './CloudPidsRestrictedEditBusyPage.js';
import { FieldError } from './components/FieldError.js';

type CloudPidsRestrictedEditExtensionErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditExtensionErrorFixtures.js').test>[2]
>[0];

/** Фильтр запроса предварительной загрузки архива из поля "CONFIGURATION FILE". */
const PRE_UPLOAD_REQUEST = { method: 'POST', pathname: data.preUploadApiPath };

/**
 * Вкладка "RESTRICTED" в сессии администратора: окно "1. EDIT RESTRICTED CONFIGURATION"
 * собственной тестовой конфигурации и проверка расширения файла.
 */
export class CloudPidsRestrictedEditExtensionErrorPage extends CloudPidsRestrictedEditBusyPage {
  /**
   * Находит поле "CONFIGURATION FILE" окна "1. EDIT RESTRICTED CONFIGURATION".
   * @returns Локатор компонента загрузки.
   */
  get uploadField(): Locator {
    return this.fileStep.locator('app-cloud-based-pids-file-upload');
  }

  /**
   * Находит ссылку выбора файла, открывающую системный диалог.
   * @returns Локатор ссылки.
   */
  get selectFileLink(): Locator {
    return this.uploadField.locator('.placeholder-text-link');
  }

  /**
   * Находит выбранный тестовый файл в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${data.testFile.name}"]`,
    );
  }

  /**
   * Находит ошибку поля "CONFIGURATION FILE": иконку и всплывающую подсказку.
   * @returns Компонент ошибки поля.
   */
  get uploadError(): FieldError {
    return new FieldError(this.uploadField.locator('app-field-error-handler'));
  }

  /**
   * Находит показанную подсказку ошибки: скрытая подсказка остаётся в DOM с классом hide.
   * @returns Локатор подсказки без класса hide.
   */
  get shownErrorTip(): Locator {
    return this.uploadError.errorTipContent.and(this.page.locator('app-tip-content:not(.hide)'));
  }

  /**
   * Находит форму первого окна после обработки нажатия "Continue" (класс ng-touched).
   * @returns Локатор отмеченной формы.
   */
  get touchedFileForm(): Locator {
    return this.fileStep.locator('form.details-form.ng-touched');
  }

  /**
   * Находит кнопку "Continue" окна "1. EDIT RESTRICTED CONFIGURATION".
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Cancel" визарда.
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.wizard.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Удаляет конфигурации кейса текущего прогона (имя с меткой прогона), дождавшись,
   * пока стенд разрешит удаление.
   */
  async deleteTestConfiguration(): Promise<void> {
    const name = data.formatTestConfigurationName();
    if (!isRunName(name.replace(/\.7z$/u, ''))) throw new Error(`Имя без метки прогона: ${name}`);
    await this.deleteWhenIdle(name);
  }

  /**
   * Preconditions: вход администратором, собственная тестовая Restricted-конфигурация,
   * вкладка "RESTRICTED", в строке конфигурации 3dot → "Edit" (окно "1. EDIT RESTRICTED CONFIGURATION").
   */
  override async prepareCase(): Promise<void> {
    const name = data.formatTestConfigurationName();
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
    await this.createConfiguration(data.buildTestArchive());
    await this.waitForProcessingFinished();
    const record = await this.findRecord(name);
    if (!record) throw new Error(`Preconditions не выполнены: нет конфигурации ${name}`);
    await this.openRestrictedTab();
    await this.openEdit(await this.findRowBySearch(name), record.id);
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.selectFileLink);
  }

  /**
   * Шаг 1: выбирает "AA-901288-002.txt" через ссылку выбора файла поля "CONFIGURATION FILE"
   * и ждёт его появления в поле; с этого момента считает запросы предзагрузки архива.
   */
  async attachNonArchiveFile(): Promise<void> {
    const { name, mimeType, content } = data.testFile;
    this.trackRequests(this.page, PRE_UPLOAD_REQUEST);
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageLoadTimeoutMs });
    // Если клик упадёт, ожидание диалога не должно стать необработанным отказом.
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${name}]`, async () => {
      await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(content) });
    });
    await this.waitFor(this.selectedFileName);
  }

  /**
   * Проверяет ошибку расширения: наводит указатель на иконку ошибки поля
   * и сверяет точный текст показанной подсказки.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkExtensionError(expectedResult: string): Promise<void> {
    const error = this.uploadError;
    await error.hover(error.errorTipIcon);
    await error.checkText(this.shownErrorTip, data.texts.errorText, expectedResult);
  }

  /**
   * Нажимает "Continue" с выбранным файлом и ждёт, пока визард обработает нажатие
   * (форма первого окна получает класс ng-touched).
   */
  async submitFileStep(): Promise<void> {
    await this.click(this.continueButton);
    await this.waitFor(this.touchedFileForm);
  }

  /**
   * Cleanup: закрывает визард кнопкой "Cancel" без сохранения, если визард открыт.
   */
  async closeWizard(): Promise<void> {
    if (!(await this.cancelButton.isVisible())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.fileStep, 'detached');
  }

  /**
   * Сценарий AA-901288-002: файл "AA-901288-002.txt" в окне "1. EDIT RESTRICTED CONFIGURATION".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkNonArchiveRejected({
    cloudPidsRestrictedEditExtensionErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditExtensionErrorFixtures): Promise<void> {
    // Шаг 1: файл не в формате .7z в поле "CONFIGURATION FILE".
    await page.attachNonArchiveFile();
    // 1.1: ошибка расширения в поле загрузки.
    await page.checkExtensionError(data.expectedError);
    // 1.2: файл не принят — после "Continue" файл остаётся с ошибкой, окно деталей не открыто,
    // файл не отправлен на предзагрузку.
    await page.submitFileStep();
    await page.checkVisibility(
      [page.selectedFileName, page.uploadError.errorTipIcon],
      data.expected,
    );
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkRequestCount(page.page, PRE_UPLOAD_REQUEST, 0, expectedResult);
  }
}

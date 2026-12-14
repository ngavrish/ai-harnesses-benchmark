import { test, type Locator } from '@playwright/test';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import { CLOUD_PIDS_RESTRICTED_EXTENSION_ERROR as data } from '../testdata/cloudPidsRestrictedExtensionError.js';
import { CloudPidsExtensionErrorPage } from './CloudPidsExtensionErrorPage.js';

type CloudPidsRestrictedExtensionErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedExtensionErrorFixtures.js').test>[2]
>[0];

/** Фильтр запроса предварительной загрузки архива из поля "CONFIGURATION FILE". */
const PRE_UPLOAD_REQUEST = { method: 'POST', pathname: data.preUploadApiPath };

/** Визард "1. ADD RESTRICTED CONFIGURATION" вкладки "RESTRICTED": проверка расширения файла. */
export class CloudPidsRestrictedExtensionErrorPage extends CloudPidsExtensionErrorPage {
  /**
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит визард создания Restricted-конфигурации (сам хост визарда браузер считает скрытым).
   * @returns Локатор визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит окно "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор первого шага визарда.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит окно "2. SPECIFY CONFIGURATION DETAILS".
   * @returns Локатор второго шага визарда.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит форму окна "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор формы первого шага.
   */
  get fileForm(): Locator {
    return this.fileStep.locator('form.details-form');
  }

  /**
   * Находит форму первого окна после обработки нажатия "Continue" (класс ng-touched).
   * @returns Локатор отмеченной формы.
   */
  get touchedFileForm(): Locator {
    return this.page.locator(
      'app-add-restricted-configuration-wizard form.details-form.ng-touched',
    );
  }

  /**
   * Находит поле "CONFIGURATION FILE" визарда.
   * @returns Локатор компонента загрузки.
   */
  override get uploadField(): Locator {
    return this.fileStep.locator('app-cloud-based-pids-file-upload');
  }

  /**
   * Находит выбранный тестовый файл в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  override get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${data.testFile.name}"]`,
    );
  }

  /**
   * Находит поле "CONFIGURATION NAME" визарда.
   * @returns Локатор поля.
   */
  get configurationNameInput(): Locator {
    return this.fileStep.locator('input[formcontrolname="configurationName"]');
  }

  /**
   * Находит кнопку "Continue" окна "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Cancel" окна "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.wizard.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "RESTRICTED"
   * и окно "1. ADD RESTRICTED CONFIGURATION" (нажата "Add configuration").
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Открыть вкладку RESTRICTED [путь=${data.routes.restrictedTab}]`, async () => {
      await this.page.goto(
        new URL(data.routes.restrictedTab, ADMIN_CCPA_MENU.credentials.baseUrl).href,
        { timeout: data.pageTimeoutMs },
      );
    });
    await this.waitFor(this.globalLoading, 'detached');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.selectFileLink);
  }

  /**
   * Шаг 1: выбирает "AA-901278-002.txt" через ссылку выбора файла поля "CONFIGURATION FILE"
   * и ждёт его появления в поле; с этого момента считает запросы предзагрузки архива.
   */
  override async attachNonArchiveFile(): Promise<void> {
    const { name, mimeType, content } = data.testFile;
    this.trackRequests(this.page, PRE_UPLOAD_REQUEST);
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageTimeoutMs });
    // Если клик упадёт, ожидание диалога не должно стать необработанным отказом.
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${name}]`, async () => {
      await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(content) });
    });
    await this.waitFor(this.selectedFileName);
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
   * Сценарий AA-901278-002: файл "AA-901278-002.txt" в поле "CONFIGURATION FILE" визарда.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkNonArchiveRejected({
    cloudPidsRestrictedExtensionErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedExtensionErrorFixtures): Promise<void> {
    // Шаг 1: файл не в формате .7z в поле "CONFIGURATION FILE".
    await page.attachNonArchiveFile();
    // 1.1: ошибка расширения в поле загрузки.
    await page.checkExtensionError(data.expectedError);
    // 1.2: файл не принят — не отправлен на предзагрузку, имя не предзаполнено,
    // после "Continue" форма первого окна недействительна и окно деталей не открыто.
    await page.checkValue(page.configurationNameInput, '', data.expected);
    await page.submitFileStep();
    await page.checkVisibility(
      [page.selectedFileName, page.uploadError.errorTipIcon],
      data.expected,
    );
    await page.checkClass(page.fileForm, data.invalidFormClass, data.expected);
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkRequestCount(page.page, PRE_UPLOAD_REQUEST, 0, expectedResult);
  }
}

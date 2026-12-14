import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as stand } from '../testdata/cloudPidsPublicCorruptArchive.js';
import type { ManyFilesArchive } from '../testdata/cloudPidsPublicFileCountError.w5.js';
import { CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR as data } from '../testdata/cloudPidsRestrictedFileCountError.w5-1.js';
import { CloudPidsPublicCorruptArchivePage } from './CloudPidsPublicCorruptArchivePage.w5.js';

type CloudPidsRestrictedFileCountErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedFileCountErrorFixtures.w5-1.js').test>[2]
>[0];

/**
 * Визард "1. ADD RESTRICTED CONFIGURATION" вкладки "RESTRICTED" раздела
 * "Cloud-Based Data For Mobile Apps": ограничение числа файлов в архиве конфигурации.
 * Вход администратора и ожидание ответов API — из CloudPidsPublicCorruptArchivePage.
 * Только UI: проверки читают экран и ответы стенда на запросы, отправленные самим приложением.
 */
export class CloudPidsRestrictedFileCountErrorPage extends CloudPidsPublicCorruptArchivePage {
  /** Тестовый архив кейса: имя с меткой прогона фиксируется на весь тест. */
  readonly archive: ManyFilesArchive = data.createTestFile();

  /** Статус ответа предзагрузки выбранного архива. */
  protected preUploadStatus = 0;

  /**
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит визард создания Restricted-конфигурации (хост визарда браузер считает скрытым).
   * @returns Локатор визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит окно "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор первого окна визарда.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит окно "2. SPECIFY CONFIGURATION DETAILS".
   * @returns Локатор второго окна визарда.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит форму окна "1. ADD RESTRICTED CONFIGURATION".
   * @returns Локатор формы.
   */
  get fileForm(): Locator {
    return this.fileStep.locator('form.details-form');
  }

  /**
   * Находит форму первого окна после обработки нажатия "Continue" (класс ng-touched).
   * @returns Локатор отмеченной формы.
   */
  get touchedFileForm(): Locator {
    return this.fileStep.locator('form.details-form.ng-touched');
  }

  /**
   * Находит поле "CONFIGURATION FILE" визарда.
   * @returns Локатор компонента загрузки.
   */
  override get uploadField(): Locator {
    return this.fileStep.locator('app-cloud-based-pids-file-upload');
  }

  /**
   * Находит ссылку выбора файла в поле "CONFIGURATION FILE".
   * @returns Локатор ссылки.
   */
  get selectFileLink(): Locator {
    return this.uploadField.locator('.placeholder-text-link');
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
   * Находит кнопку "Cancel" визарда.
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.wizard.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Находит кнопку "Submit" окна "2. SPECIFY CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  override get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Открывает страницу стенда со своим тайм-аутом загрузки (стенд после перезапуска
   * отдаёт страницы дольше общего тайм-аута метода).
   * @param path Путь страницы.
   */
  async openStandPage(path: string): Promise<void> {
    await test.step(`Открыть страницу [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, { timeout: stand.pageLoadTimeoutMs });
    });
  }

  /** Входит администратором через форму и дожидается портала. */
  override async logIn(): Promise<void> {
    const { email, password } = stand.admin;
    await this.page.context().clearCookies();
    await this.openStandPage(stand.routes.login);
    await this.waitFor(this.emailInput);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(stand.api.login, 'POST');
    await this.click(this.logInButton);
    const response = await this.waitForApiResponse(login, stand.api.login);
    if (!response.ok()) throw new Error(`POST ${stand.api.login}: HTTP ${response.status()}`);
    await test.step(`Дождаться портала [адрес=${stand.portalUrl.source}]`, () =>
      this.page.waitForURL(stand.portalUrl, { timeout: stand.pageLoadTimeoutMs }));
  }

  /**
   * Preconditions: вход администратором, вкладка "RESTRICTED" и окно
   * "1. ADD RESTRICTED CONFIGURATION" (нажата кнопка "Add configuration").
   */
  async openStartPage(): Promise<void> {
    await this.logIn();
    await this.openStandPage(data.routes.restrictedTab);
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.selectFileLink);
    await this.waitFor(this.fileInput, 'attached');
  }

  /**
   * Шаг 1: выбирает архив "AA-901278-004.7z" с 1 300 001 файлом в поле "CONFIGURATION FILE"
   * и ждёт ответа предзагрузки (стенд проверяет число файлов сразу при выборе).
   */
  async attachManyFilesArchive(): Promise<void> {
    const file = this.archive;
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    this.preUploadStatus = (await this.waitForApiResponse(preUpload, data.api.preUpload)).status();
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /** Нажимает "Continue" с выбранным архивом и ждёт, пока визард обработает нажатие. */
  async submitFileStep(): Promise<void> {
    await this.click(this.continueButton);
    await this.waitFor(this.touchedFileForm);
  }

  /** Cleanup: закрывает визард кнопкой "Cancel" без сохранения, если визард открыт. */
  async closeWizard(): Promise<void> {
    if (!(await this.cancelButton.isVisible())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.fileStep, 'detached');
  }

  /**
   * Сценарий AA-901278-004: архив с 1 300 001 файлом в поле "CONFIGURATION FILE" визарда
   * создания Restricted-конфигурации.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkTooManyFilesRejected({
    cloudPidsRestrictedFileCountErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedFileCountErrorFixtures): Promise<void> {
    // Шаг 1: загрузить в поле "CONFIGURATION FILE" архив "AA-901278-004.7z" с 1 300 001 файлом.
    await page.attachManyFilesArchive();
    // 1.1: в поле загрузки — ошибка числа файлов (подсказка значка ошибки у выбранного файла).
    await page.checkVisibility(page.errorIconImage, data.expected11);
    await page.hover(page.errorIconImage);
    await page.checkVisibility(page.uploadErrorText, data.expected11);
    await page.checkText(page.uploadErrorText, data.fileCountError, data.expected11);
    // 1.2: файл не принят — предзагрузка отклонена, имя не предзаполнено, после "Continue"
    // первое окно недействительно, окно деталей с кнопкой "Submit" не открыто.
    await page.checkEqual(
      page.preUploadStatus >= 400,
      true,
      `1.2 Предзагрузка архива отклонена стендом [статус=${page.preUploadStatus}]`,
      data.expected12,
    );
    await page.checkValue(page.configurationNameInput, '', data.expected12);
    await page.submitFileStep();
    await page.checkVisibility(
      [page.findSelectedFile(page.archive.name), page.errorIconImage],
      data.expected12,
    );
    await page.checkClass(page.fileForm, data.invalidFormClass, data.expected12);
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected12);
    await page.checkEqual(
      await page.submitButton.isVisible(),
      false,
      '1.2 Кнопка "Submit" окна деталей недоступна',
      expectedResult,
    );
  }
}

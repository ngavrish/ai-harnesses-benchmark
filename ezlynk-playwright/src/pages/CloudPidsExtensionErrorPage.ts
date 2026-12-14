import { test, type Locator } from '@playwright/test';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import { CLOUD_PIDS_EXTENSION_ERROR as data } from '../testdata/cloudPidsExtensionError.js';
import { AdminCcpaMenuPage } from './AdminCcpaMenuPage.js';
import { FieldError } from './components/FieldError.js';

type CloudPidsExtensionErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsExtensionErrorFixtures.js').test>[2]
>[0];

/** Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps" администратора: поле загрузки .7z. */
export class CloudPidsExtensionErrorPage extends AdminCcpaMenuPage {
  /**
   * Находит поле загрузки конфигурации на вкладке "PUBLIC".
   * @returns Локатор компонента загрузки.
   */
  get uploadField(): Locator {
    return this.page.locator('app-cloud-based-pids-file-upload');
  }

  /**
   * Находит ссылку выбора файла, открывающую системный диалог.
   * @returns Локатор ссылки выбора файла.
   */
  get selectFileLink(): Locator {
    return this.uploadField.locator('.placeholder-text-link');
  }

  /**
   * Находит выбранный тестовый файл в поле загрузки (атрибут title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${data.testFile.name}"]`,
    );
  }

  /**
   * Находит ошибку поля загрузки: иконку и всплывающую подсказку.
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
   * Выполняет Preconditions: вход администратором и вкладка "PUBLIC"
   * с загруженной текущей публичной конфигурацией.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    const configLoaded = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.publicConfigApiPath,
      { timeout: data.pageTimeoutMs },
    );
    // Если переход упадёт, ожидание ответа не должно стать необработанным отказом.
    configLoaded.catch(() => undefined);
    await test.step(`Открыть вкладку PUBLIC [путь=${data.routes.publicTab}]`, async () => {
      await this.page.goto(
        new URL(data.routes.publicTab, ADMIN_CCPA_MENU.credentials.baseUrl).href,
        {
          timeout: data.pageTimeoutMs,
        },
      );
    });
    await test.step(`Дождаться публичной конфигурации [путь=${data.publicConfigApiPath}]`, async () => {
      const response = await configLoaded;
      if (!response.ok())
        throw new Error(`GET ${data.publicConfigApiPath}: статус ${response.status()}`);
    });
    await this.waitFor(this.globalLoading, 'detached');
    await this.waitFor(this.selectFileLink);
  }

  /**
   * Шаг 1: выбирает тестовый файл не в формате .7z через ссылку выбора файла
   * и ждёт его появления в поле загрузки. "Submit" не нажимается.
   */
  async attachNonArchiveFile(): Promise<void> {
    const { name, mimeType, content } = data.testFile;
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageTimeoutMs });
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${name}]`, async () => {
      await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(content) });
    });
    await this.waitFor(this.selectedFileName);
  }

  /**
   * Проверяет ошибку расширения в поле загрузки: наводит указатель на иконку ошибки поля
   * и одной проверкой сверяет точный текст показанной подсказки.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkExtensionError(expectedResult: string): Promise<void> {
    const error = this.uploadError;
    await error.hover(error.errorTipIcon);
    await error.checkText(this.shownErrorTip, data.errorText, expectedResult);
  }

  /**
   * Сценарий AA-901267-001: файл "AA-901267.txt" в поле загрузки вкладки "PUBLIC".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkNonArchiveUploadError({
    cloudPidsExtensionErrorPage: page,
    expectedResult,
  }: CloudPidsExtensionErrorFixtures): Promise<void> {
    await page.attachNonArchiveFile();
    await page.checkExtensionError(expectedResult);
  }
}

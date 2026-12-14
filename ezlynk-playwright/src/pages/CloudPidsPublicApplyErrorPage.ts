import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_EXTENSION_ERROR as publicTab } from '../testdata/cloudPidsExtensionError.js';
import { CLOUD_PIDS_PUBLIC_APPLY_ERROR as data } from '../testdata/cloudPidsPublicApplyError.js';
import { CloudPidsExtensionErrorPage } from './CloudPidsExtensionErrorPage.js';

type CloudPidsPublicApplyErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsPublicApplyErrorFixtures.js').test>[2]
>[0];

/**
 * Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps" администратора: загрузка недопустимой
 * конфигурации и уведомление об ошибке применения.
 */
export class CloudPidsPublicApplyErrorPage extends CloudPidsExtensionErrorPage {
  /** Тестовый файл кейса (имя с меткой прогона). */
  readonly caseFile = data.testFile;

  /**
   * Находит поле выбора файла компонента загрузки.
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.uploadField.locator('input[type="file"]');
  }

  /**
   * Находит кнопку "Submit" вкладки "PUBLIC".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('.pids-config-footer app-button')
      .filter({ hasText: data.texts.submit });
  }

  /**
   * Находит уведомление об ошибке применения конфигурации вверху страницы.
   * @returns Локатор уведомления.
   */
  get failedNotification(): Locator {
    return this.page.locator('app-page-notification').filter({
      has: this.page.locator('.page-notification__label', {
        hasText: data.texts.failedLabelPrefix,
      }),
    });
  }

  /**
   * Находит заголовок уведомления об ошибке применения.
   * @returns Локатор заголовка.
   */
  get notificationLabel(): Locator {
    return this.failedNotification.locator('.page-notification__label');
  }

  /**
   * Находит текст уведомления об ошибке применения.
   * @returns Локатор текста.
   */
  get notificationDescription(): Locator {
    return this.failedNotification.locator('.page-notification__description');
  }

  /**
   * Читает текущую публичную конфигурацию стенда.
   * @returns Тело ответа API публичной конфигурации.
   */
  readPublicConfiguration(): Promise<unknown> {
    return test.step(`Прочитать публичную конфигурацию [путь=${publicTab.publicConfigApiPath}]`, async () => {
      const response = await this.page.request.get(
        new URL(publicTab.publicConfigApiPath, this.page.url()).href,
      );
      if (!response.ok())
        throw new Error(`GET ${publicTab.publicConfigApiPath}: HTTP ${response.status()}`);
      return (await response.json()) as unknown;
    });
  }

  /** Шаг 1: загружает файл "AA-901274.7z" в поле загрузки. */
  async attachCorruptArchive(): Promise<void> {
    const file = this.caseFile;
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitFor(
      this.uploadField.locator(`app-single-file app-truncate-text-middle[title="${file.name}"]`),
    );
  }

  /**
   * Сценарий AA-901274-001: недопустимая публичная конфигурация не применяется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.2.
   */
  static async checkPublicFailedToApply({
    cloudPidsPublicApplyErrorPage: page,
    expectedResult,
  }: CloudPidsPublicApplyErrorFixtures): Promise<void> {
    // Исходная конфигурация зафиксирована (Preconditions).
    const before = await page.readPublicConfiguration();
    // Шаг 1: файл "AA-901274.7z" в поле загрузки.
    await page.attachCorruptArchive();
    // Шаг 2: "Submit".
    await page.click(page.submitButton);
    // 2.1: изменения не применены — публичная конфигурация осталась прежней.
    await page.checkDeepEqual(
      await page.readPublicConfiguration(),
      before,
      '2.1 Публичная конфигурация после "Submit"',
      data.expectedNotApplied,
    );
    // 2.2: уведомление "Configuration failed to apply: {name}" с текстом "Please try again.".
    const name = page.caseFile.name;
    await page.waitFor(page.notificationLabel);
    await page.checkText(page.notificationLabel, data.getFailedLabel(name), expectedResult);
    await page.checkText(
      page.notificationDescription,
      data.texts.failedDescription,
      expectedResult,
    );
  }
}

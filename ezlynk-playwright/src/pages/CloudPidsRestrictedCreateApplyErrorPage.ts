import { expect, test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common } from '../testdata/cloudPidsRestrictedApplyError.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_APPLY_ERROR as data } from '../testdata/cloudPidsRestrictedCreateApplyError.js';
import { CloudPidsRestrictedApplyErrorPage } from './CloudPidsRestrictedApplyErrorPage.js';

type CloudPidsRestrictedCreateApplyErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateApplyErrorFixtures.js').test>[2]
>[0];

/** Найденная по названию restricted-конфигурация. */
type FoundRecord = { id: number; name: string; inProcessing?: boolean };

/** Итог обработки созданной конфигурации. */
type ProcessingOutcome = 'pending' | 'failed' | 'applied';

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * мастер "Add configuration" с недопустимым файлом и уведомление об ошибке применения.
 */
export class CloudPidsRestrictedCreateApplyErrorPage extends CloudPidsRestrictedApplyErrorPage {
  /** Название конфигурации, которое мастер заполнил по имени файла. */
  private configurationName = data.testFile.name;

  /**
   * Находит поле "CONFIGURATION NAME" мастера.
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.wizard.locator('input[formcontrolname="configurationName"]');
  }

  /**
   * Возвращает название конфигурации кейса.
   * @returns Название из поля "CONFIGURATION NAME".
   */
  get caseName(): string {
    return this.configurationName;
  }

  /**
   * Находит restricted-конфигурации с названием кейса (поиск по названию, точное совпадение).
   * @returns Записи конфигураций.
   */
  async findCaseRecords(): Promise<FoundRecord[]> {
    const name = this.configurationName;
    const { records } = await this.readApi<{ records: FoundRecord[] }>(
      `${data.api.search}${encodeURIComponent(name)}`,
    );
    return records.filter((record) => record.name === name);
  }

  /**
   * Находит идентификаторы конфигураций кейса.
   * @returns Идентификаторы.
   */
  override async findCaseIds(): Promise<number[]> {
    return (await this.findCaseRecords()).map(({ id }) => id);
  }

  /**
   * Читает название конфигурации из уведомления об ошибке применения на стенде.
   * @returns Название или пустая строка, если уведомления нет.
   */
  async readFailedName(): Promise<string> {
    const response = await this.sendBrowserRequest('GET', common.api.failed);
    if (response.status === 204 || response.body.trim() === '') return '';
    if (response.status !== 200)
      throw new Error(`GET ${common.api.failed}: HTTP ${response.status}`);
    return (JSON.parse(response.body) as { name?: string }).name ?? '';
  }

  /** Скрывает уведомление об ошибке применения, только если оно относится к конфигурации кейса. */
  async closeOwnFailedNotification(): Promise<void> {
    if ((await this.readFailedName()) !== this.configurationName) return;
    const dismissed = await this.sendBrowserRequest('DELETE', common.api.failed);
    if (dismissed.status !== 200)
      throw new Error(`DELETE ${common.api.failed}: HTTP ${dismissed.status}`);
  }

  /**
   * Preconditions: вход администратором, обработка конфигураций на стенде не идёт (блокировка общая),
   * стартовая страница — вкладка "RESTRICTED".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
  }

  /** Шаг 1: "Add configuration" — ждёт окна "1. ADD RESTRICTED CONFIGURATION". */
  async openAddWizard(): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.checkTextContains(this.fileStep, data.texts.addStep1);
  }

  /** Шаг 2: загружает недопустимый файл в "CONFIGURATION FILE" и запоминает название конфигурации. */
  async attachInvalidArchive(): Promise<void> {
    await this.attachArchive(data.testFile);
    this.configurationName =
      await test.step(`Прочитать название конфигурации [поле=${this.nameInput}]`, async () => {
        await expect(this.nameInput).not.toHaveValue('');
        return this.nameInput.inputValue();
      });
  }

  /**
   * Шаг 3: не меняя "CONFIGURATION NAME" и "VERSION", нажимает "Continue", затем "Submit" в окне
   * "2. SPECIFY CONFIGURATION DETAILS" и ждёт создания.
   */
  async submitConfiguration(): Promise<void> {
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.addStep2);
    const created = this.waitForApi(common.api.restricted, 'POST');
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Определяет итог обработки созданной конфигурации.
   * @returns "failed" — стенд сообщил об ошибке применения; "applied" — конфигурация в списке и не
   * в обработке; "pending" — обработка идёт.
   */
  async readProcessingOutcome(): Promise<ProcessingOutcome> {
    if ((await this.readFailedName()) === this.configurationName) return 'failed';
    const records = await this.findCaseRecords();
    return records.length > 0 && records.every((record) => record.inProcessing !== true)
      ? 'applied'
      : 'pending';
  }

  /** Ждёт, пока стенд завершит обработку созданной конфигурации (ошибкой или применением). */
  async waitForCreateOutcome(): Promise<void> {
    await test.step(`Дождаться результата обработки [конфигурация=${this.configurationName}]`, () =>
      expect
        .poll(() => this.readProcessingOutcome(), {
          message: `Обработка конфигурации ${this.configurationName} не завершилась`,
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .not.toBe('pending'));
  }

  /**
   * Cleanup: ждёт завершения обработки конфигурации кейса, скрывает её уведомление об ошибке
   * применения и удаляет конфигурацию, если она появилась в списке.
   */
  override async cleanCase(): Promise<void> {
    const name = this.configurationName;
    try {
      await this.waitForProcessingFinished(name, (record) => record.name === name);
    } finally {
      try {
        await this.closeOwnFailedNotification();
      } finally {
        await this.deleteConfigurations(await this.findCaseIds());
      }
    }
  }

  /**
   * Сценарий AA-901285-001: создание Restricted-конфигурации с недопустимым файлом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.2.
   */
  static async checkCreateFailedToApply({
    cloudPidsRestrictedCreateApplyErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedCreateApplyErrorFixtures): Promise<void> {
    // Шаг 1: "Add configuration".
    await page.openAddWizard();
    // Шаг 2: файл "AA-901285.7z" в "CONFIGURATION FILE".
    await page.attachInvalidArchive();
    // Шаг 3: "Continue", затем "Submit".
    await page.submitConfiguration();
    await page.waitForCreateOutcome();
    // Вкладка запрашивает уведомление при загрузке и при опросе строк "в обработке"; если обработка
    // упала до перезагрузки списка после "Submit", опроса нет — поэтому вкладка открывается заново.
    await page.openRestrictedTab();
    const name = page.caseName;
    // 3.1: изменения не применены — конфигурации с этим названием нет ни в списке API, ни в таблице.
    await page.checkDeepEqual(
      await page.findCaseIds(),
      [],
      '3.1 Конфигурации с названием кейса в списке после "Submit"',
      data.expectedNotApplied,
    );
    await page.checkElementCount(page.findRow(name), 0, data.expectedNotApplied);
    // 3.2: уведомление "Configuration failed to apply: {name}" с текстом "Please try again.".
    await page.waitFor(page.notificationLabel);
    await page.checkText(page.notificationLabel, data.getFailedLabel(name), expectedResult);
    await page.checkText(
      page.notificationDescription,
      data.texts.failedDescription,
      expectedResult,
    );
  }
}

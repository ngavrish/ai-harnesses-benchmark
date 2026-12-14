import { test } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_CREATE_BUSY as data } from '../testdata/cloudPidsRestrictedCreateBusy.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.js';
import { CloudPidsRestrictedEditBusyPage } from './CloudPidsRestrictedEditBusyPage.js';

type CloudPidsRestrictedCreateBusyFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateBusyFixtures.js').test>[2]
>[0];

/**
 * Вкладка "RESTRICTED" в сессии администратора: создание Restricted-конфигурации, пока
 * применяется другая (крупная), и окно "Configuration cannot be applied".
 */
export class CloudPidsRestrictedCreateBusyPage extends CloudPidsRestrictedEditBusyPage {
  /**
   * Preconditions: вход администратором, ни одна конфигурация не в обработке (блокировка общая
   * для стенда), стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCreateBusyCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
    await this.openRestrictedTab();
  }

  /**
   * "Add configuration" → архив в "CONFIGURATION FILE" → "Continue": открывает окно
   * "2. SPECIFY CONFIGURATION DETAILS".
   * @param file Архив конфигурации.
   */
  async fillAddWizard(file: ArchiveFile): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.checkTextContains(this.fileStep, data.texts.addStep1);
    await this.selectArchive(file);
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    await this.checkTextContains(this.detailsStep, data.texts.addStep2);
  }

  /**
   * Нажимает "Submit" в окне "2. SPECIFY CONFIGURATION DETAILS".
   */
  async clickSubmit(): Promise<void> {
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit }));
  }

  /**
   * Шаг 1 (первая часть): создаёт конфигурацию из крупного архива и ждёт закрытия мастера.
   */
  async addLargeConfiguration(): Promise<void> {
    const file = data.buildLargeArchive();
    await this.fillAddWizard(file);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.clickSubmit();
    await this.waitForOkResponse(created, `POST создание ${file.name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Проверяет, что крупная конфигурация ещё обрабатывается (условие второго "Submit").
   */
  override async checkLargeStillProcessing(): Promise<void> {
    const name = data.formatArchiveName('large');
    const processing = (await this.findRecord(name))?.inProcessing === true;
    await test.step(`Проверить обработку крупной конфигурации [имя=${name}, идёт=${processing}]`, () => {
      if (!processing)
        throw new Error(
          'Подготовка данных: обработка крупного архива завершилась до "Submit" — увеличьте архив',
        );
    });
  }

  /**
   * Шаг 1 (вторая часть): "Add configuration" → второй архив → "Continue" → "Submit";
   * проверяет окно "Configuration cannot be applied" (1.1).
   * @param expectedResult Пункт ожидаемого результата 1.1.
   */
  async checkSubmitRejected(expectedResult: string): Promise<void> {
    await this.fillAddWizard(data.buildNewArchive());
    await this.checkLargeStillProcessing();
    await this.clickSubmit();
    await this.checkText(this.infoModalTitle, data.texts.cannotApplyTitle, expectedResult);
  }

  /**
   * Cleanup: ждёт окончания применения и удаляет конфигурации кейса (вторая стендом не
   * создаётся, но удаляется, если появилась).
   */
  async cleanCreateBusyCase(): Promise<void> {
    await this.openRestrictedTab();
    await this.deleteWhenIdle(data.formatArchiveName('large'));
    await this.deleteWhenIdle(data.formatArchiveName('new'));
  }

  /**
   * Сценарий AA-901287-001: создание Restricted-конфигурации во время обработки крупной.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkCreateWhileApplying({
    cloudPidsRestrictedCreateBusyPage: page,
    expectedResult,
  }: CloudPidsRestrictedCreateBusyFixtures): Promise<void> {
    // Шаг 1: крупный архив → "Submit".
    await page.addLargeConfiguration();
    // Шаг 1: пока обработка не завершена — второй архив → "Submit"; 1.1.
    await page.checkSubmitRejected(expectedResult);
  }
}

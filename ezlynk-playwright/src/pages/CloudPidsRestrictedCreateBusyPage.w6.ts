import { expect, test, type Locator } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common,
  type ArchiveFile,
} from '../testdata/cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_BUSY as data } from '../testdata/cloudPidsRestrictedCreateBusy.w6.js';
import { CloudPidsRestrictedCreateApplyErrorPage } from './CloudPidsRestrictedCreateApplyErrorPage.w6.js';

type CloudPidsRestrictedCreateBusyFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateBusyFixtures.w6.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций из ответа поиска, который получило приложение. */
type FoundRecord = { id: number; name: string; inProcessing?: boolean | null };

/**
 * Вкладка "RESTRICTED" в сессии администратора: создание Restricted-конфигурации, пока
 * применяется другая (крупная), и окно "Configuration cannot be applied". Состояние стенда
 * читается только с экрана и из ответов, которые приложение получает само.
 */
export class CloudPidsRestrictedCreateBusyPage extends CloudPidsRestrictedCreateApplyErrorPage {
  /** Метка попытки: повторы теста в одном воркере не путают свои конфигурации. */
  private readonly attempt = Date.now().toString(36);

  /** Крупный архив первой конфигурации этого прогона. */
  readonly largeFile: ArchiveFile = data.buildLargeArchive(this.attempt);

  /** Архив второй конфигурации этого прогона. */
  readonly newFile: ArchiveFile = data.buildNewArchive(this.attempt);

  /** Названия конфигураций, которые этот прогон отправил кнопкой "Submit". */
  private readonly submittedNames: string[] = [];

  /**
   * Находит заголовок всплывающего информационного окна.
   * @returns Локатор заголовка.
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal app-modal-title .title');
  }

  /**
   * "Add configuration" → архив в "CONFIGURATION FILE" → "Continue": открывает окно
   * "2. SPECIFY CONFIGURATION DETAILS".
   * @param file Архив конфигурации.
   * @returns Название конфигурации из поля "CONFIGURATION NAME".
   */
  async fillAddWizard(file: ArchiveFile): Promise<string> {
    await this.openAddWizard();
    const preUpload = this.waitForApi(common.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}, байт=${file.buffer.length}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
    const name =
      await test.step(`Прочитать название конфигурации [поле=${this.nameInput}]`, async () => {
        await expect(this.nameInput).not.toHaveValue('');
        return this.nameInput.inputValue();
      });
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.addStep2);
    return name;
  }

  /**
   * Нажимает "Submit" в окне "2. SPECIFY CONFIGURATION DETAILS" и запоминает название для Cleanup.
   * @param name Название отправляемой конфигурации.
   */
  async clickSubmit(name: string): Promise<void> {
    this.submittedNames.push(name);
    await this.click(this.submitButton);
  }

  /**
   * Ищет конфигурации полем "Search by configuration name or version", как пользователь, и читает
   * ответ поиска, который получило приложение.
   * @param name Название конфигурации.
   * @returns Записи с точным названием.
   */
  async readRecordsByName(name: string): Promise<FoundRecord[]> {
    const found = this.waitForApiText(common.api.restricted, (url) =>
      [...url.searchParams.values()].includes(name),
    );
    await this.fill(this.searchInput, name);
    const text = await test.step(`Дождаться ответа поиска [название=${name}]`, () => found);
    const { records } = JSON.parse(text) as { records: FoundRecord[] };
    return records.filter((record) => record.name === name);
  }

  /**
   * Шаг 1 (первая часть): создаёт конфигурацию из крупного архива и ждёт закрытия мастера.
   * @returns Название крупной конфигурации.
   */
  async addLargeConfiguration(): Promise<string> {
    const name = await this.fillAddWizard(this.largeFile);
    const created = this.waitForApi(common.api.restricted, 'POST');
    await this.clickSubmit(name);
    await this.waitForOkResponse(created, `POST создание ${name}`);
    await this.waitFor(this.wizard, 'detached');
    return name;
  }

  /**
   * Проверяет, что крупная конфигурация ещё обрабатывается (условие второго "Submit"): поиск по её
   * названию на вкладке и ответ поиска, который получило приложение.
   * @param name Название крупной конфигурации.
   */
  async checkLargeStillProcessing(name: string): Promise<void> {
    const records = await this.readRecordsByName(name);
    await this.waitFor(this.findRow(name));
    const processing = records.some((record) => record.inProcessing === true);
    await test.step(`Проверить обработку крупной конфигурации [имя=${name}, идёт=${processing}]`, () => {
      if (!processing)
        throw new Error(
          'Подготовка данных: обработка крупного архива завершилась до "Submit" — увеличьте архив',
        );
    });
  }

  /**
   * Шаг 1 (вторая часть): пока крупная конфигурация обрабатывается — "Add configuration" → второй
   * архив → "Continue" → "Submit"; проверяет окно "Configuration cannot be applied" (1.1).
   * @param largeName Название крупной конфигурации.
   * @param expectedResult Пункт ожидаемого результата 1.1.
   */
  async checkSubmitRejected(largeName: string, expectedResult: string): Promise<void> {
    await this.checkLargeStillProcessing(largeName);
    const name = await this.fillAddWizard(this.newFile);
    await this.clickSubmit(name);
    await this.checkText(this.infoModalTitle, data.texts.cannotApplyTitle, expectedResult);
  }

  /**
   * Удаляет конфигурацию этого прогона через UI по id из ответа поиска: поиск по названию →
   * 3dot → "Delete" → "Delete". Пока на стенде идёт обработка любой конфигурации, стенд отвечает на
   * удаление ошибкой — тогда вкладка открывается заново и удаление повторяется.
   * @param name Название конфигурации этого прогона.
   */
  async deleteOwnByName(name: string): Promise<void> {
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        const own = await this.readRecordsByName(name);
        if (own.length === 0) return;
        const row = this.findRow(name);
        await this.waitFor(row);
        await this.click(row.locator('app-context-menu'));
        await this.click(this.findMenuItem(data.texts.delete));
        const removal = this.waitForApi(common.api.restricted, 'DELETE');
        await this.click(
          this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
        );
        const response = await removal;
        const body = response.request().postDataJSON() as { explicitEntities?: number[] } | null;
        const ids = body?.explicitEntities;
        if (ids) {
          expect(ids, `DELETE удаляет только свою конфигурацию ${name}`).toEqual(
            own.map(({ id }) => id),
          );
        }
        if (!response.ok()) throw new Error(`DELETE ${name}: HTTP ${response.status()}`);
        await this.waitFor(row, 'detached');
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
  }

  /**
   * Cleanup: ждёт окончания применения конфигураций этого прогона и удаляет их (вторая стендом
   * не создаётся, но удаляется, если появилась). Чужие данные не трогаются.
   */
  async cleanCreateBusyCase(): Promise<void> {
    const names = [...this.submittedNames];
    if (names.length === 0) return;
    await this.waitForProcessingFinished(names.join(', '), (record) => names.includes(record.name));
    for (const name of names) await this.deleteOwnByName(name);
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
    const largeName = await page.addLargeConfiguration();
    // Шаг 1: пока обработка не завершена — второй архив → "Submit"; 1.1.
    await page.checkSubmitRejected(largeName, expectedResult);
  }
}

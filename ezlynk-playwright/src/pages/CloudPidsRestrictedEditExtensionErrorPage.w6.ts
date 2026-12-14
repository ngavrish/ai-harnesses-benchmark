import { expect, test, type Locator } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common,
  type ArchiveFile,
} from '../testdata/cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_EXTENSION_ERROR as data } from '../testdata/cloudPidsRestrictedEditExtensionError.w6.js';
import { CloudPidsRestrictedCreateApplyErrorPage } from './CloudPidsRestrictedCreateApplyErrorPage.w6.js';
import { FieldError } from './components/FieldError.w6-1.js';

type CloudPidsRestrictedEditExtensionErrorFixtures = Parameters<
  Parameters<
    typeof import('../testdata/cloudPidsRestrictedEditExtensionErrorFixtures.w6.js').test
  >[2]
>[0];

/** Запись списка restricted-конфигураций из ответа поиска, который получило приложение. */
type FoundRecord = { id: number; name: string; inProcessing?: boolean | null };

/** Фильтр запроса предварительной загрузки архива из поля "CONFIGURATION FILE". */
const PRE_UPLOAD_REQUEST = { method: 'POST', pathname: data.preUploadApiPath };

/**
 * Вкладка "RESTRICTED" в сессии администратора: окно "1. EDIT RESTRICTED CONFIGURATION"
 * собственной тестовой конфигурации и проверка расширения файла. Состояние стенда читается
 * только с экрана и из ответов, которые приложение получает само.
 */
export class CloudPidsRestrictedEditExtensionErrorPage extends CloudPidsRestrictedCreateApplyErrorPage {
  /** Метка попытки: повторы теста в одном воркере не путают свои конфигурации. */
  private readonly attempt = Date.now().toString(36);

  /** Архив собственной тестовой конфигурации этого прогона. */
  readonly ownArchive: ArchiveFile = data.buildTestArchive(this.attempt);

  /** Название собственной тестовой конфигурации из поля "CONFIGURATION NAME" мастера. */
  private ownName = '';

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
   * Находит кнопку "Cancel" визарда.
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.wizard.locator('app-button').filter({ hasText: data.texts.cancel });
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
   * Создаёт собственную тестовую конфигурацию через "Add configuration": архив прогона →
   * "Continue" → "Submit"; запоминает название для Cleanup.
   */
  async createOwnConfiguration(): Promise<void> {
    const file = this.ownArchive;
    await this.openAddWizard();
    const preUpload = this.waitForApi(common.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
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
    const created = this.waitForApi(common.api.restricted, 'POST');
    this.ownName = name;
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, `POST создание ${name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Открывает окно "1. EDIT RESTRICTED CONFIGURATION" своей конфигурации: поиск по названию →
   * 3dot строки → "Edit"; ждёт карточку, которую запросило приложение.
   */
  async openOwnEdit(): Promise<void> {
    const name = this.ownName;
    await this.openRestrictedTab();
    const [own] = await this.readRecordsByName(name);
    if (!own) throw new Error(`Preconditions не выполнены: поиск не нашёл конфигурацию ${name}`);
    const row = this.findRow(name);
    await this.waitFor(row);
    const details = this.waitForApi(`${common.api.restricted}/${own.id}`);
    await this.click(row.locator('app-context-menu'));
    await this.click(this.findMenuItem(data.texts.edit));
    await this.waitForOkResponse(details, `GET конфигурация ${own.id}`);
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.selectFileLink);
  }

  /**
   * Preconditions: вход администратором, обработка конфигураций на стенде не идёт, собственная
   * тестовая Restricted-конфигурация применена, вкладка "RESTRICTED", в её строке 3dot → "Edit"
   * (окно "1. EDIT RESTRICTED CONFIGURATION").
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.createOwnConfiguration();
    const name = this.ownName;
    await this.waitForProcessingFinished(name, (record) => record.name === name);
    await this.openOwnEdit();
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
  async clickContinueWithFile(): Promise<void> {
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
   * Cleanup: удаляет собственную конфигурацию этого прогона по id из ответа поиска через UI:
   * поиск по названию → 3dot → "Delete" → "Delete". Пока на стенде идёт обработка любой
   * конфигурации, стенд отвечает на удаление ошибкой — тогда вкладка открывается заново
   * и удаление повторяется. Чужие данные не трогаются.
   */
  async deleteOwnConfigurationById(): Promise<void> {
    const name = this.ownName;
    if (!name) return;
    await this.waitForProcessingFinished(name, (record) => record.name === name);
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
    await page.clickContinueWithFile();
    await page.checkVisibility(
      [page.selectedFileName, page.uploadError.errorTipIcon],
      data.expected,
    );
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkRequestCount(page.page, PRE_UPLOAD_REQUEST, 0, expectedResult);
  }
}

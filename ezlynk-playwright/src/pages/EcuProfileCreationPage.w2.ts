import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_CREATION as data } from '../testdata/ecuProfileCreation.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.w2.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Сколько раз скачивать ECM-файл, если тело ответа с файлом не пришло. */
const ECM_DOWNLOAD_ATTEMPTS = 2;

type CreationFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCreationFixtures.w2.js').test>[2]
>[0];

type VehicleField = keyof typeof data.vehicleFields;

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type RootListBody = { records?: Array<{ value: CalIdRecord }> };

type MapConfigsWindow = { aa900434MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Визард "Add ECU Profile" из таблицы всех PUBLIC Cal ID и подготовка кейса AA-900434-001. */
export class EcuProfileCreationPage extends EcuProfileCanCommandPage {
  /** Идентификатор профиля, созданного тестом на шаге 14. */
  creationProfileId: number | undefined;

  private ecmDownload: Download | undefined;

  private rootRecord: CalIdRecord | undefined;

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит визард создания ECU-профиля.
   * @returns Локатор компонента визарда.
   */
  get creationWizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.creationWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага по тексту.
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит значение поля шага "1. Review applicable vehicles" по подписи.
   * @param field Поле из данных кейса.
   * @returns Локатор значения поля.
   */
  getVehicleValue(field: VehicleField): Locator {
    return this.activeStep
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.vehicleFields[field] }) })
      .locator('app-pair-content');
  }

  /**
   * Находит редактируемые элементы в теле видимого шага.
   * @returns Локатор полей ввода.
   */
  get activeStepControls(): Locator {
    return this.activeStep.locator(
      'app-modal-body input, app-modal-body select, app-modal-body textarea, app-modal-body [contenteditable="true"]',
    );
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага 3.
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?".
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит пункт "No configuration" списка ECM CONFIGURATION.
   * @returns Локатор пункта списка.
   */
  get noConfigurationItem(): Locator {
    return this.activeStep.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит переключатель "PUBLIC PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get publicProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит элементы хлебных крошек страницы.
   * @returns Локатор элементов хлебных крошек.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор последней крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит заголовок окна удаления ECU-профиля.
   * @returns Локатор заголовка окна "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`).first();
  }

  /**
   * Ожидает HTTP-ответ с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    // Тело ответа с файлом иногда не приходит: вкладка открывается заново и скачивание повторяется.
    for (let attempt = 1; !this.ecmDownload; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
      await this.click(block.locator('.download-link'));
      await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
      this.ecmDownload = await this.confirmDownload(
        data.api.passwordSecret,
        data.fileTransferTimeoutMs / ECM_DOWNLOAD_ATTEMPTS,
      ).catch((error: unknown) => {
        if (attempt >= ECM_DOWNLOAD_ATTEMPTS) throw error;
        return undefined;
      });
    }
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Удаляет профиль, созданный тестом, по его id с вкладки INFO.
   */
  async deleteCreatedProfiles(): Promise<void> {
    if (this.creationProfileId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.creationProfileId);
    this.creationProfileId = undefined;
  }

  /**
   * Удаляет профиль строки через 3dot → "Delete" и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param row Строка профиля в папке Cal ID.
   */
  async deleteProfileRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC и запоминает запись Cal ID кейса.
   */
  async openPublicCalIdTable(): Promise<void> {
    const listLoaded = this.startSlowResponseWait(
      data.api.publicRoot,
      (response) => new URL(response.url()).pathname === data.api.publicRoot && response.ok(),
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    const body = (await (await listLoaded()).json()) as RootListBody;
    this.rootRecord = body.records?.find((record) => record.value.calId === data.calId)?.value;
    if (!this.rootRecord) throw new Error(`Нет Cal ID ${data.calId} в таблице PUBLIC`);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.waitFor(this.addProfileButton);
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, скачивание ECM-файла, таблица PUBLIC Cal ID.
   */
  async prepareCreationCase(): Promise<void> {
    await this.logIn();
    await this.deleteCreatedProfiles();
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
  }

  /**
   * Удаляет созданный профиль и скачанный файл.
   */
  async cleanUpCase(): Promise<void> {
    await this.deleteCreatedProfiles();
    await this.deleteDownloadedFiles();
  }

  /**
   * Подключает в странице ожидание полной загрузки конфигураций карт Cal ID.
   * Шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900434MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(path))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, data.api.mapConfigs));
  }

  /**
   * Дожидается, пока страница прочитает тело ответа myEcuMapConfigs.
   */
  async waitForMapConfigs(): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900434MapConfigs));
  }

  /**
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser');
    const validated = this.startSlowResponseWait(
      data.api.validateEcm,
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.oemNoRadio);
  }

  /**
   * Сценарий AA-900434-001: визард "Add ECU Profile" создаёт public-профиль в корне Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublicProfileCreation({
    creationPage: page,
    expectedResult,
  }: CreationFixtures): Promise<void> {
    const root = page.rootRecord;
    if (!root) throw new Error('Не прочитана запись Cal ID корневой папки');

    // Шаг 1: Add ECU Profile в строке Cal ID.
    await page.trackMapConfigs();
    await page.click(page.addProfileButton);
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.review),
      data.expected.reviewStep,
    );
    for (const field of Object.keys(data.vehicleFields) as VehicleField[])
      await page.checkVisibility(page.getVehicleValue(field), data.expected.reviewStep);
    await page.checkElementCount(page.activeStepControls, 0, data.expected.reviewStep);
    const expectedValues: Record<VehicleField, string> = {
      make: root.make.name,
      year: root.yearRange.value,
      model: root.modelRange.name,
      engine: root.engine.name,
      transmission: root.transmission.name,
      calId: root.calId,
    };
    for (const field of Object.keys(expectedValues) as VehicleField[])
      await page.checkText(
        page.getVehicleValue(field),
        formatExactText(expectedValues[field]),
        data.expected.rootValues,
      );

    // Шаг 2: Next.
    await page.waitForMapConfigs();
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.name),
      data.expected.nameStep,
    );

    // Шаги 3–4: имя профиля и Next.
    await page.fill(page.activeStep.locator('input[formcontrolname="name"]'), data.profileName);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.upload));

    // Шаги 5–7: ECM-файл и "No" в "Is this file OEM?".
    await page.selectEcmFile();
    await page.click(page.oemNoRadio.locator('label'));
    await page.checkClass(page.oemNoRadio.locator('.dot'), /\bchecked\b/);

    // Шаги 8–9: Next и "No configuration".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.configuration));
    await page.click(page.noConfigurationItem);
    await page.checkClass(page.noConfigurationItem, /\bcheck\b/);

    // Шаги 10–11: Next до "5. Add details" и Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.createAs));

    // Шаги 12–13: PUBLIC PROFILE и снятый "Open in Editor".
    await page.click(page.publicProfileRadio.locator('label'));
    await page.checkClass(page.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    // Выбор PUBLIC сам снимает чекбокс; повторный клик отметил бы его снова.
    if (await page.openInEditorBox.locator('.icon.checked').count())
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 14: Create.
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    page.creationProfileId = id;
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}/profile/${id}/info`),
      {},
      data.expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, data.expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.profileName),
      data.expected.infoOpened,
    );
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      data.expected.infoOpened,
    );

    // Проверка 14.2: корневая папка Cal ID на PUBLIC.
    await page.openRoute(data.routes.publicFolder);
    await page.scrollToListRow(page.getProfileRowById(id).locator('.profile-name-link'));
    await page.checkVisibility(page.getProfileRowById(id), data.expected.inPublicRoot);
    await page.checkElementCount(page.breadcrumbItems, 2, data.expected.inPublicRoot);
    await page.checkText(
      page.breadcrumbItems.first(),
      data.rootBreadcrumb,
      data.expected.inPublicRoot,
    );
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.calId),
      data.expected.inPublicRoot,
    );
    await page.checkText(
      page.getProfileRowById(id).locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

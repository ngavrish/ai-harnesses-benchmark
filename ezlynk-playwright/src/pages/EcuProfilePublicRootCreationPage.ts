import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_CREATION as data } from '../testdata/ecuProfileCreation.w8.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type CreationFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicRootCreationFixtures.js').test>[2]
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

/** Сколько раз открывать папку заново, если строка не догрузилась. */
const FOLDER_OPEN_ATTEMPTS = 2;
/** Сколько раз кликнуть заголовок "Name", чтобы включить сортировку по возрастанию. */
const NAME_SORT_CLICKS = 2;
/** Запрос порции списка корня Cal ID на PUBLIC. */
const PUBLIC_FOLDER_LIST = `/api/ECUProfile/list/public/${data.calId}`;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "Add ECU Profile" из таблицы всех PUBLIC Cal ID (кейс AA-900434-001): только действия
 * пользователя в UI, своя строка ищется прокруткой, уборка — свой профиль по id.
 */
export class EcuProfilePublicRootCreationPage extends EcuProfileCanCommandBasePage {
  private ecmDownload: Download | undefined;

  private rootRecord: CalIdRecord | undefined;

  /** Id профиля, созданного этим прогоном: только его удаляет уборка. */
  private createdId: number | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.page
      .locator('app-create-ecu-profile-wizard-modal')
      .locator('app-modal-wizard-step:not(.hidden-step)');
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
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Ожидает ответ на запрос, который отправило приложение, подключая слушатель сразу.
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
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1":
   * строка профиля ищется в корне PUBLIC прокруткой, id берётся из её test-id.
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', sourceRow);
    const testId = await this.getAttribute(sourceRow.first(), 'test-id', { required: true });
    const sourceId = /^ecu_profile_id_(\d+)$/.exec(testId)?.[1];
    if (!sourceId) throw new Error(`Строка ${data.sourceProfileName} без id профиля: ${testId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Находит кликабельную ячейку заголовка "Name" таблицы папки.
   * @returns Локатор ячейки сортировки по имени.
   */
  get nameHeaderCell(): Locator {
    return this.page
      .locator('app-table-header-cell')
      .filter({ hasText: /^\s*Name\s*$/ })
      .locator('.cell.cursor-pointer, .cell-name')
      .first();
  }

  /**
   * Сортирует таблицу открытой папки по имени по возрастанию кликами по заголовку "Name", сверяясь
   * с запросом порции, который отправляет само приложение.
   */
  async sortFolderByNameAsc(): Promise<void> {
    await this.waitFor(this.nameHeaderCell);
    for (let click = 1; click <= NAME_SORT_CLICKS; click += 1) {
      const listed = this.startSlowResponseWait(
        PUBLIC_FOLDER_LIST,
        (response) =>
          new URL(response.url()).pathname.toLowerCase() === PUBLIC_FOLDER_LIST.toLowerCase(),
        data.fileTransferTimeoutMs,
      );
      await this.click(this.nameHeaderCell);
      const sortDir = new URL((await listed()).url()).searchParams.get('sortDir');
      if (sortDir?.toLowerCase() === 'asc') return;
    }
    throw new Error('Сортировка папки по имени по возрастанию не включилась');
  }

  /**
   * Открывает корень Cal ID на PUBLIC, сортирует по имени по возрастанию и догружает порции до строки:
   * по убыванию перед "AA-900434 …" стоят сотни записей "Z …", "AAT-REAL …" и "AA-9005…" других прогонов.
   * Если строка не догрузилась (порция оборвалась), папка открывается заново.
   * @param row Строка профиля.
   */
  async openPublicFolderAscAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= FOLDER_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(data.routes.publicFolder);
      await this.sortFolderByNameAsc();
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC и запоминает запись Cal ID кейса из ответа,
   * который запросило само приложение.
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
   * Выполняет Preconditions: вход, скачивание ECM-файла, таблица PUBLIC Cal ID.
   */
  async prepareCreationCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
  }

  /**
   * Удаляет профиль, созданный этим прогоном, и скачанный файл.
   */
  async cleanUpCase(): Promise<void> {
    const id = this.createdId;
    if (this.loggedIn && id !== undefined) {
      await this.deleteOwnProfileById(id);
      this.createdId = undefined;
    }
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
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    page.createdId = id;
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

    // Проверка 14.2: строка профиля в корневой папке Cal ID на PUBLIC.
    const row = page.getProfileRowById(id);
    await page.openPublicFolderAscAtRow(row);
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
    await page.checkVisibility(row, data.expected.inPublicRoot);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

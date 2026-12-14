import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT as data } from '../testdata/ecuProfilePublicFromDraftRoot.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type PublicFromDraftRootFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicFromDraftRootFixtures.w7.js').test>[2]
>[0];

type VehicleField = keyof typeof data.vehicleFields;

type ProfileFolder = 'public' | 'draft';

/** Запись Cal ID корневой папки из ответа списка, который запросило само приложение. */
type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * "+ New" → "Create ECU Profile" как PUBLIC из корневой DRAFT-папки Cal ID (кейс AA-900436-001).
 * Тест работает только через UI: исходный профиль ищется прокруткой своей папки, id созданного
 * профиля — из ответа стенда на "Create", отправленного самим приложением; уборка удаляет только его.
 */
export class EcuProfilePublicFromDraftRootPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  protected caseLoggedIn = false;

  private ecmDownload: Download | undefined;

  private draftRootRecord: CalIdRecord | undefined;

  /** Профиль, созданный этим прогоном: только его удаляет уборка. */
  protected createdProfileId: number | undefined;

  /** Ожидание конфигураций карт Cal ID: шаг 1 визарда игнорирует "Next", пока приложение их не прочитало. */
  protected mapConfigsLoaded: (() => Promise<Response>) | undefined;

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции ("Create ECU Profile").
   * @returns Локатор опции дропдауна.
   */
  getNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профиля "AAT-REAL ECMTCM 1" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get sourceRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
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
   * Находит активную вкладку раздела ECU Profiles или профиля.
   * @returns Локатор ссылки активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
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
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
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
   * Находит блок загрузки "ECM BINARY FILE" шага "3. Upload binary files".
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
   * Находит кнопку "Delete" окна "DELETE 1 ITEM".
   * @returns Локатор кнопки подтверждения удаления.
   */
  get deleteModalButton(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-button', {
      hasText: data.deleteOption,
    });
  }

  /**
   * Ожидает HTTP-ответ на запрос, который отправит само приложение, подключая слушатель сразу.
   * @param path Путь запроса.
   * @param method HTTP-метод запроса или undefined для любого.
   * @param timeout Сколько ждать ответа.
   * @param query Условие на параметры запроса, если важно, какой из одинаковых запросов ждать.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    path: string,
    method: string | undefined,
    timeout: number,
    query: (params: URLSearchParams) => boolean = () => true,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          (method === undefined || response.request().method() === method) &&
          url.pathname === path &&
          query(url.searchParams)
        );
      },
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в корне ${data.calId} (${folder}): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" в корне Cal ID на вкладке PUBLIC и скачивает его ECM-файл F1112C67E.bin
   * со вкладки "BINARIES & CONFIGURATIONS" ссылкой "Download" с паролем {{TEST_PASSWORD}}.
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolderAtRow('public', this.sourceRowsByName);
    await this.checkElementCount(this.sourceRowsByName, 1);
    const sourceId = await this.readRowProfileId(this.sourceRowsByName);
    await this.openRoute(`${data.routes.publicRoot}/profile/${sourceId}/files`);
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
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loadTimeoutMs });
    const validated = this.startAppResponseWait(
      data.api.validateEcm,
      undefined,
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
   * Проверяет хлебные крошки корня Cal ID: раздел вкладки и Cal ID, без подпапок.
   * @param folder Вкладка раздела ECU Profiles.
   * @param expectedResult Пункт Expected results, если проверка относится к нему.
   */
  async checkRootBreadcrumbs(folder: ProfileFolder, expectedResult?: string): Promise<void> {
    const [section = '', calId = ''] = data.breadcrumbs[folder];
    await this.checkText(this.breadcrumbItems.first(), formatExactText(section), expectedResult);
    await this.checkText(this.breadcrumbLast, formatExactText(calId), expectedResult);
    await this.checkElementCount(this.breadcrumbItems, 2, expectedResult);
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и запоминает запись Cal ID из ответа списка, который
   * приложение запросило при открытии папки (эталон 2.2).
   */
  async openDraftRoot(): Promise<void> {
    // Конфигурации карт приложение может запросить уже при открытии папки: ожидание подключается заранее.
    this.mapConfigsLoaded = this.startAppResponseWait(
      data.api.mapConfigs,
      undefined,
      data.fileTransferTimeoutMs,
    );
    const listed = this.startAppResponseWait(
      data.api.draftRootList,
      'GET',
      data.listTimeoutMs,
      (params) => params.get('folderId') === null,
    );
    await this.openRoute(data.routes.draftRoot);
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список корня DRAFT получен приложением');
    const { calId: record } = (await response.json()) as { calId?: CalIdRecord };
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Ответ ${data.api.draftRootList} без полной записи calId`);
    await this.checkEqual(record.calId, data.calId, 'запись Cal ID корневой папки кейса');
    await this.waitFor(this.newButton);
    await this.checkRootBreadcrumbs('draft');
    this.draftRootRecord = record;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
      const path = `${route}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(page.locator('app-context-menu-item', { hasText: data.deleteOption }));
      const deleted = this.startAppResponseWait(
        data.api.deleteItems,
        'DELETE',
        data.deleteTimeoutMs,
      );
      await this.click(this.deleteModalButton);
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по id через UI.
   */
  async deleteCreatedProfile(): Promise<void> {
    if (!this.caseLoggedIn || this.page.isClosed() || this.createdProfileId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.createdProfileId);
    this.createdProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM-файла, корень DRAFT Cal ID.
   */
  async preparePublicFromDraftRootCase(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.saveEcmFile();
    await this.openDraftRoot();
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль и скачанный файл даже после ошибок.
   */
  async cleanUpPublicFromDraftRootCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCreatedProfile(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900436-001: "+ New" → "Create ECU Profile" в корне DRAFT как PUBLIC создаёт профиль
   * в корне PUBLIC того же Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublicProfileFromDraftRoot({
    publicFromDraftRootPage: page,
    expectedResult,
  }: PublicFromDraftRootFixtures): Promise<void> {
    const { expected } = data;
    const root = page.draftRootRecord;
    const mapConfigsLoaded = page.mapConfigsLoaded;
    if (!root || !mapConfigsLoaded) throw new Error('Не открыт корень DRAFT Cal ID');

    // Шаги 1–2: "+ New" и "Create ECU Profile"; 2.1 шаг "1. Review applicable vehicles".
    await page.click(page.newButton);
    await page.click(page.getNewOption(data.createProfileOption));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.review),
      expected.reviewStep,
    );
    const expectedValues: Record<VehicleField, string> = {
      make: root.make.name,
      year: root.yearRange.value,
      model: root.modelRange.name,
      engine: root.engine.name,
      transmission: root.transmission.name,
      calId: root.calId,
    };
    const fields = Object.keys(expectedValues) as VehicleField[];
    for (const field of fields)
      await page.checkVisibility(page.getVehicleValue(field), expected.reviewStep);
    await page.checkElementCount(page.activeStepControls, 0, expected.reviewStep);

    // 2.2: значения полей = Cal ID корневой папки.
    for (const field of fields)
      await page.checkText(
        page.getVehicleValue(field),
        formatExactText(expectedValues[field]),
        expected.rootValues,
      );

    // Шаг 3: Next (после того как приложение дочитало конфигурации карт); 3.1 шаг "2. Enter ecu profile name".
    const configs = await mapConfigsLoaded();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.name),
      expected.nameStep,
    );

    // Шаги 4–5: имя профиля и Next.
    const nameInput = page.activeStep.locator('input[formcontrolname="name"]');
    await page.fill(nameInput, data.profileName);
    await page.checkValue(nameInput, data.profileName);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.upload));

    // Шаги 6–8: ECM-файл в диалоге выбора файла и "No" в "Is this file OEM?".
    await page.selectEcmFile();
    await page.click(page.oemNoRadio.locator('label'));
    await page.checkClass(page.oemNoRadio.locator('.dot'), /\bchecked\b/);

    // Шаги 9–10: Next и "No configuration".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.configuration));
    await page.click(page.noConfigurationItem);
    await page.checkClass(page.noConfigurationItem, /\bcheck\b/);

    // Шаги 11–12: Next до "5. Add details" и Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.createAs));

    // Шаги 13–14: PUBLIC PROFILE и снятый "Open in Editor" (выбор PUBLIC на стенде уже снимает его).
    await page.click(page.publicProfileRadio.locator('label'));
    await page.checkClass(page.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    await page.waitFor(page.openInEditorBox.locator('.icon'));
    if ((await page.openInEditorBox.locator('.icon.checked').count()) > 0)
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 15: Create; id профиля — из ответа стенда на запрос приложения.
    const created = page.startAppResponseWait(
      data.api.createProfile,
      'POST',
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    page.createdProfileId = id;

    // 15.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(
      page.page,
      new RegExp(`/list/public/${data.calId}/profile/${id}/info`),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.profileName),
      expected.infoOpened,
    );
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      expected.infoOpened,
    );

    // 15.2: профиль в таблице корня того же Cal ID на вкладке PUBLIC (строка ищется прокруткой).
    const row = page.getProfileRowById(id);
    await page.openFolderAtRow('public', row);
    await page.checkRootBreadcrumbs('public', expected.inPublicRoot);
    await page.checkVisibility(row, expected.inPublicRoot);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CREATION as creation } from '../testdata/ecuProfileCreation.w6.js';
import { ECU_PROFILE_PUBLIC_IN_SUBFOLDER as data } from '../testdata/ecuProfilePublicInSubfolder.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type PublicInSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicInSubfolderFixtures.w6.js').test>[2]
>[0];

type VehicleField = keyof typeof creation.vehicleFields;

type ProfileFolder = 'public' | 'draft';

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type FolderListBody = { calId?: CalIdRecord };

type MapConfigsWindow = { aa900435MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Читает числовой id из test-id строки списка ECU Profiles.
 * @param row Строка списка.
 * @param prefix Префикс test-id ("ecu_profile_id_", "ecu_folder_id_").
 * @returns Идентификатор записи.
 */
async function readRowId(row: Locator, prefix: string): Promise<number> {
  const testId = (await row.getAttribute('test-id')) ?? '';
  const id = new RegExp(`^${prefix}(\\d+)$`).exec(testId)?.[1];
  if (!id) throw new Error(`Нет id в строке списка: test-id="${testId}"`);
  return Number(id);
}

/** "+ New" → "Create ECU Profile" как PUBLIC в подпапке PUBLIC корневой папки Cal ID (кейс AA-900435-001). */
export class EcuProfilePublicInSubfolderPage extends EcuProfileBinaryDownloadPage {
  private ecmDownload: Download | undefined;

  private caseFolderId: number | undefined;

  private createdProfileId: number | undefined;

  private caseCalIdRecord: CalIdRecord | undefined;

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции ("Create folder", "Create ECU Profile").
   * @returns Локатор опции дропдауна.
   */
  getNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит открытое модальное окно папки ("Create folder", "DELETE 1 ITEM").
   * @returns Локатор содержимого модального окна.
   */
  get folderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.folderModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна папки по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFolderModalButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строк таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Идентификатор папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(`app-table-body app-table-body-row[test-id="ecu_folder_id_${id}"]`);
  }

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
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
   * Находит все отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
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
   * @param field Поле шага.
   * @returns Локатор значения поля.
   */
  getVehicleValue(field: VehicleField): Locator {
    return this.activeStep
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: creation.vehicleFields[field] }),
      })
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
      has: this.page.locator('app-modal-body-title .title', { hasText: creation.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?".
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: creation.oemNo });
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
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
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
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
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
   * Открывает корневую папку Cal ID или её подпапку на вкладке PUBLIC и дожидается ответа списка,
   * который запросило само приложение.
   * @param folderId Id подпапки; без него открывается корень Cal ID.
   * @returns Тело ответа приложению на список папки.
   */
  async openList(folderId?: number): Promise<FolderListBody> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    const apiPath = data.api.lists.public;
    // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше 15 с.
    const listed = this.startSlowResponseWait(
      apiPath,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === apiPath &&
          url.searchParams.get('folderId') === expectedFolder &&
          response.ok()
        );
      },
      data.listTimeoutMs,
    );
    const root = data.routes.publicRoot;
    await this.openRoute(folderId === undefined ? root : `${root}/folder/${folderId}`);
    const body = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.newButton);
    return body;
  }

  /**
   * Догружает порции ленивого списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока в DOM не появится нужная строка или пока список не перестанет расти.
   * @param row Локатор строки списка или элемента внутри неё.
   * @param readTotal Число записей папки из ответа порции, который запросило само приложение.
   * @param maxPortions Сколько порций списка догружать в поисках строки.
   */
  async scrollToListRow(
    row: Locator,
    readTotal: () => number | undefined = () => undefined,
    maxPortions: number = data.maxListPortions,
  ): Promise<void> {
    const rows = this.tableRows;
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < maxPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает корень Cal ID на PUBLIC/DRAFT с сортировкой по имени по убыванию и догружает порции до строки;
   * если строка не догрузилась (оборванная порция), открывает папку заново.
   * @param row Строка списка.
   * @param folder Вкладка раздела ECU Profiles.
   * @param maxPortions Сколько порций списка догружать в поисках строки.
   * @returns true, если строка найдена.
   */
  async openFolderAtRow(
    row: Locator,
    folder: ProfileFolder = 'public',
    maxPortions: number = data.maxListPortions,
  ): Promise<boolean> {
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${root}${data.folderSortQuery}`);
        await this.scrollToListRow(link, () => total, maxPortions);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await link.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1":
   * строка профиля ищется прокруткой корня PUBLIC, id берётся из её test-id.
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const row = this.getProfileRow(creation.sourceProfileName).first();
    if (!(await this.openFolderAtRow(row)))
      throw new Error(`Нет профиля ${creation.sourceProfileName} в PUBLIC ${data.calId}`);
    const sourceId = await readRowId(row, 'ecu_profile_id_');
    await this.openRoute(`${data.routes.publicRoot}/profile/${sourceId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: creation.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, creation.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      creation.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${creation.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Подключает в странице ожидание полной загрузки конфигураций карт Cal ID, которые запрашивает
   * само приложение: шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${creation.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900435MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(path))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, creation.api.mapConfigs));
  }

  /**
   * Дожидается, пока страница прочитает тело ответа myEcuMapConfigs.
   */
  async waitForMapConfigs(): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [путь=${creation.api.mapConfigs}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900435MapConfigs));
  }

  /**
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser');
    const validated = this.startSlowResponseWait(
      creation.api.validateEcm,
      (response) => new URL(response.url()).pathname === creation.api.validateEcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${creation.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: creation.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.oemNoRadio);
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.profileMenuButton.first();
    const folders: ProfileFolder[] = ['public', 'draft'];
    for (const folder of folders) {
      const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
      await this.openRoute(`${root}/profile/${id}/info`);
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.listTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.listTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactText(data.deleteOption) }),
      );
      await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
      const deleted = this.startSlowResponseWait(
        data.api.deleteItems,
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === data.api.deleteItems,
        data.deleteTimeoutMs,
      );
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
      return;
    }
  }

  /**
   * Удаляет профиль, созданный этим прогоном (по id из ответа на "Create").
   */
  async deleteCreatedProfile(): Promise<void> {
    if (this.createdProfileId === undefined) return;
    await this.deleteOwnProfileById(this.createdProfileId);
    this.createdProfileId = undefined;
  }

  /**
   * Удаляет подпапку, созданную этим прогоном, из корня PUBLIC через 3dot → "Delete" → "Delete"
   * в окне "DELETE 1 ITEM"; строка ищется по id прокруткой списка.
   */
  async deleteCaseFolder(): Promise<void> {
    if (this.caseFolderId === undefined) return;
    const row = this.getFolderRowById(this.caseFolderId);
    if (!(await this.openFolderAtRow(row))) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getFolderModalButton(data.deleteOption));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление папки принято стендом');
    await this.waitFor(row, 'detached');
    this.caseFolderId = undefined;
  }

  /**
   * Открывает корень Cal ID на PUBLIC, запоминает запись Cal ID из ответа приложению (эталон 2.2)
   * и создаёт подпапку кейса через "+ New" → "Create folder"; id подпапки берётся из test-id её строки.
   */
  async createCaseFolder(): Promise<void> {
    const { calId: record } = await this.openList();
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Ответ ${data.api.lists.public} без полной записи calId`);
    await this.checkEqual(record.calId, data.calId, 'запись Cal ID корневой папки кейса');
    this.caseCalIdRecord = record;

    await this.click(this.newButton);
    await this.click(this.getNewOption(data.createFolderOption));
    await this.fill(this.folderNameInput, data.folderName);
    const created = this.startSlowResponseWait(
      data.api.createFolder,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder,
      data.listTimeoutMs,
    );
    await this.click(this.getFolderModalButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание папки принято стендом');
    await this.waitFor(this.folderModal, 'detached');
    // POST возвращает пустое тело: id папки берётся из test-id её строки в списке корня.
    const row = this.getFolderRow(data.folderName).first();
    await this.scrollToListRow(row);
    if ((await row.count()) === 0 && !(await this.openFolderAtRow(row)))
      throw new Error(`В корне PUBLIC ${data.calId} нет папки ${data.folderName}`);
    this.caseFolderId = await readRowId(row, 'ecu_folder_id_');
  }

  /**
   * Открывает подпапку кейса на вкладке PUBLIC.
   */
  async openCaseSubfolder(): Promise<void> {
    if (this.caseFolderId === undefined) throw new Error('Подпапка кейса не создана');
    await this.openList(this.caseFolderId);
    await this.checkText(this.breadcrumbLast, formatExactText(data.folderName));
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM-файла, PUBLIC подпапка кейса открыта.
   */
  async preparePublicInSubfolderCase(): Promise<void> {
    await this.logIn();
    await this.saveEcmFile();
    await this.createCaseFolder();
    await this.openCaseSubfolder();
  }

  /**
   * Выполняет Cleanup: удаляет созданные этим прогоном профиль и подпапку и скачанный файл даже после ошибок.
   */
  async cleanUpPublicInSubfolderCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteCreatedProfile(),
      () => this.deleteCaseFolder(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900435-001: "+ New" → "Create ECU Profile" в PUBLIC подпапке как PUBLIC создаёт профиль
   * в этой подпапке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublicProfileInSubfolder({
    publicInSubfolderPage: page,
    expectedResult,
  }: PublicInSubfolderFixtures): Promise<void> {
    const { expected } = data;
    const root = page.caseCalIdRecord;
    if (!root || page.caseFolderId === undefined) throw new Error('Не подготовлена подпапка кейса');

    // Шаги 1–2: "+ New" и "Create ECU Profile"; 2.1 шаг "1. Review applicable vehicles".
    await page.click(page.newButton);
    await page.trackMapConfigs();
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

    // Шаг 3: Next; 3.1 шаг "2. Enter ecu profile name".
    await page.waitForMapConfigs();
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

    // Шаг 15: Create; id профиля — из ответа на запрос, который отправило приложение.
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
    page.createdProfileId = id;

    // 15.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(
      page.page,
      new RegExp(`/list/public/${data.calId}/.*profile/${id}/info`),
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

    // 15.2: профиль в таблице исходной PUBLIC подпапки (строка ищется прокруткой списка).
    await page.openCaseSubfolder();
    const row = page.getProfileRowById(id);
    await page.scrollToListRow(row);
    await page.checkVisibility(row, expected.inSubfolder);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

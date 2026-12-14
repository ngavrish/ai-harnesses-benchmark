import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CREATION as creation } from '../testdata/ecuProfileCreation.js';
import { ECU_PROFILE_PUBLIC_SUBFOLDER as data } from '../testdata/ecuProfilePublicSubfolder.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type PublicSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicSubfolderFixtures.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfileCreationPage['getVehicleValue']>[0];

type ProfileFolder = keyof typeof data.api.lists;

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type FolderListBody = {
  calId?: CalIdRecord;
  folders?: Array<{ id: number; name: string; parentId: number | null }>;
  profiles?: Array<{ id: number; name: string }>;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** "+ New" → "Create ECU Profile" как DRAFT в подпапке PUBLIC корневой папки Cal ID (кейс AA-900441-001). */
export class EcuProfilePublicSubfolderPage extends EcuProfileCreationPage {
  private subfolderId: number | undefined;

  private caseCalIdRecord: CalIdRecord | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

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
   * Находит все отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Открывает корневую папку Cal ID или её подпапку на вкладке PUBLIC/DRAFT и читает ответ списка.
   * @param folder Вкладка раздела ECU Profiles.
   * @param folderId Id подпапки; без него открывается корень Cal ID.
   * @returns Тело ответа списка папки.
   */
  async openList(folder: ProfileFolder, folderId?: number): Promise<FolderListBody> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    const apiPath = data.api.lists[folder];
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
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    await this.openRoute(folderId === undefined ? root : `${root}/folder/${folderId}`);
    const body = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.newButton);
    return body;
  }

  /**
   * Читает полный список папки через API стенда в сессии техника (таблица грузит по 15 строк).
   * @param folder Вкладка раздела ECU Profiles.
   * @param folderId Id подпапки; без него читается корень Cal ID.
   * @returns Тело ответа списка папки.
   */
  async readFullList(folder: ProfileFolder, folderId?: number): Promise<FolderListBody> {
    const folderQuery = folderId === undefined ? '' : `&folderId=${folderId}`;
    const path = `${data.api.lists[folder]}?${data.api.fullListQuery}${folderQuery}`;
    return test.step(`Прочитать полный список папки [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список папки: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1";
   * профиль ищется в полном списке корня PUBLIC (в первой порции таблицы его может не быть).
   */
  override async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const { profiles = [] } = await this.readFullList('public');
    const source = profiles.find((profile) => profile.name === creation.sourceProfileName);
    if (!source)
      throw new Error(`Нет профиля ${creation.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicRoot}/profile/${source.id}/files`);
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
   * Догружает таблицу текущей папки прокруткой до конца документа, пока не появится строка.
   * @param row Строка, которую нужно найти.
   */
  async scrollToRow(row: Locator): Promise<void> {
    for (let load = 0; load < data.maxScrollLoads; load += 1) {
      if ((await row.count()) > 0) return;
      const rendered = await this.tableRows.count();
      await this.scrollToBottom(this.page.locator('html'));
      try {
        await this.waitFor(this.tableRows.nth(rendered), 'attached');
      } catch {
        return;
      }
    }
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: ProfileFolder, id: number): Promise<void> {
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    await this.openRoute(`${root}/profile/${id}/info`);
    await this.click(this.profileMenuButton);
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
  }

  /**
   * Удаляет профили кейса этого прогона из корня Cal ID на вкладках DRAFT и PUBLIC.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.loggedIn) return;
    for (const folder of ['draft', 'public'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Удаляет первую папку с указанным именем через 3dot → "Delete" → "Delete" в окне с предупреждением.
   * @param name Имя папки в текущей таблице.
   */
  async deleteFolderRow(name: string): Promise<void> {
    const rows = this.getFolderRow(name);
    await this.waitFor(rows.first());
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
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
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Удаляет из корня PUBLIC папки кейса этого прогона вместе с их содержимым.
   */
  async deleteCaseFolders(): Promise<void> {
    if (!this.loggedIn) return;
    await this.openList('public');
    const { folders = [] } = await this.readFullList('public');
    const count = folders.filter(
      (folder) =>
        folder.name === data.folderName && isRunName(folder.name) && folder.parentId === null,
    ).length;
    for (let index = 0; index < count; index += 1) await this.deleteFolderRow(data.folderName);
    this.subfolderId = undefined;
  }

  /**
   * Открывает корень Cal ID на PUBLIC, запоминает запись Cal ID (эталон 2.2) и создаёт подпапку кейса
   * через "+ New" → "Create folder".
   */
  async createCaseFolder(): Promise<void> {
    const { calId: record } = await this.openList('public');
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
    // POST возвращает пустое тело: id папки берётся из полного списка корня.
    const { folders = [] } = await this.readFullList('public');
    this.subfolderId = folders.find(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    )?.id;
    if (this.subfolderId === undefined)
      throw new Error(`В корне PUBLIC ${data.calId} нет папки ${data.folderName}`);
  }

  /**
   * Открывает подпапку кейса на вкладке PUBLIC.
   * @returns Тело ответа списка подпапки.
   */
  async openCaseSubfolder(): Promise<FolderListBody> {
    if (this.subfolderId === undefined) throw new Error('Подпапка кейса не создана');
    const body = await this.openList('public', this.subfolderId);
    await this.checkText(this.breadcrumbLast, formatExactText(data.folderName));
    return body;
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, скачивание ECM-файла, PUBLIC подпапка кейса открыта.
   */
  async preparePublicSubfolderCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteCaseProfiles();
    await this.deleteCaseFolders();
    await this.saveEcmFile();
    await this.createCaseFolder();
    await this.openCaseSubfolder();
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль, подпапку кейса и скачанный файл даже после ошибок.
   */
  async cleanUpPublicSubfolderCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteCaseProfiles(),
      () => this.deleteCaseFolders(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900441-001: "+ New" → "Create ECU Profile" в PUBLIC подпапке как DRAFT создаёт профиль
   * в корне DRAFT; в PUBLIC подпапке профиля нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftFromPublicSubfolder({
    publicSubfolderPage: page,
    expectedResult,
  }: PublicSubfolderFixtures): Promise<void> {
    const { expected } = data;
    const root = page.caseCalIdRecord;
    const folderId = page.subfolderId;
    if (!root || folderId === undefined) throw new Error('Не подготовлена подпапка кейса');

    // Шаги 1–2: "+ New" и "Create ECU Profile".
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

    // Шаги 13–14: DRAFT PROFILE и снятый "Open in Editor" (при DRAFT он отмечен по умолчанию).
    await page.click(page.draftProfileRadio.locator('label'));
    await page.checkClass(page.draftProfileRadio.locator('.dot'), /\bchecked\b/);
    await page.waitFor(page.openInEditorBox.locator('.icon.checked'));
    await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 15: Create.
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

    // 15.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(
      page.page,
      new RegExp(`/list/(public|draft)/${data.calId}/.*profile/${id}/info`),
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

    // Шаг 16: корневая папка Cal ID на вкладке DRAFT; 16.1 профиль в её таблице.
    await page.openList('draft');
    await page.checkElementCount(page.breadcrumbItems, 2, expected.inDraftRoot);
    await page.checkText(
      page.breadcrumbItems.first(),
      data.draftRootCrumbs.root,
      expected.inDraftRoot,
    );
    await page.checkText(page.breadcrumbLast, data.draftRootCrumbs.calId, expected.inDraftRoot);
    const draftRoot = await page.readFullList('draft');
    await page.checkContains(
      (draftRoot.profiles ?? []).map((profile) => `${profile.id} ${profile.name}`),
      `${id} ${data.profileName}`,
      'профиль в списке корневой папки DRAFT',
      expected.inDraftRoot,
    );
    const draftRow = page.getProfileRowById(id);
    await page.scrollToRow(draftRow);
    await page.checkVisibility(draftRow, expected.inDraftRoot);
    await page.checkText(
      draftRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expected.inDraftRoot,
    );

    // Шаг 17: PUBLIC подпапка кейса; 17.1 профиля в её таблице нет.
    const subfolder = await page.openCaseSubfolder();
    await page.checkEqual(
      (subfolder.profiles ?? []).some((profile) => profile.id === id),
      false,
      'профиль в списке подпапки PUBLIC',
      expected.notInPublicFolder,
    );
    await page.checkElementCount(page.getProfileRowById(id), 0, expected.notInPublicFolder);
    await page.checkElementCount(page.getProfileRow(data.profileName), 0, expectedResult);
  }
}

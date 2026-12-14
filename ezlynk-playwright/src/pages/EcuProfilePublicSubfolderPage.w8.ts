import type { Locator, Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLIC_SUBFOLDER as data } from '../testdata/ecuProfilePublicSubfolder.w8.js';
import { EcuProfilePublicRootCreationPage } from './EcuProfilePublicRootCreationPage.js';

type PublicSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicSubfolderFixtures.w8.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfilePublicRootCreationPage['getVehicleValue']>[0];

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

/**
 * "+ New" → "Create ECU Profile" как DRAFT в подпапке PUBLIC корневой папки Cal ID (кейс AA-900441-001):
 * только действия пользователя в UI, свои строки ищутся прокруткой, уборка — только созданное прогоном.
 */
export class EcuProfilePublicSubfolderPage extends EcuProfilePublicRootCreationPage {
  /** Id подпапки, созданной этим прогоном (из test-id её строки). */
  private ownFolderId: number | undefined;

  /** Id профиля, созданного этим прогоном (из ответа на "Create"). */
  private ownProfileId: number | undefined;

  private caseCalIdRecord: CalIdRecord | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private isLoggedIn = false;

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
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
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
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Открывает корень Cal ID на PUBLIC или DRAFT с сортировкой по имени по убыванию и догружает порции
   * прокруткой, пока не появится строка: перед ней бывают сотни записей других прогонов.
   * Если строка не догрузилась (порция оборвалась), корень открывается заново.
   * @param folder Вкладка раздела ECU Profiles.
   * @param row Строка, которую нужно найти.
   */
  async openRootAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}?sortBy=name&sortDir=desc`);
      for (let pass = 0; pass < data.rootScrollPasses; pass += 1) {
        const shown = await this.tableRows.count();
        await this.scrollToListRow(row);
        if ((await row.count()) > 0) return;
        if ((await this.tableRows.count()) === shown) break;
      }
    }
  }

  /**
   * Открывает подпапку кейса на вкладке PUBLIC и читает ответ списка, который запросило само приложение.
   * @returns Тело ответа списка подпапки.
   */
  async openCaseSubfolder(): Promise<FolderListBody> {
    const folderId = this.ownFolderId;
    if (folderId === undefined) throw new Error('Подпапка кейса не создана');
    const apiPath = data.api.publicList;
    // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше 15 с.
    const listed = this.startSlowResponseWait(
      apiPath,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === apiPath &&
          url.searchParams.get('folderId') === String(folderId) &&
          response.ok()
        );
      },
      data.listTimeoutMs,
    );
    await this.openRoute(`${data.routes.publicRoot}/folder/${folderId}`);
    const body = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.newButton);
    await this.checkText(this.breadcrumbLast, formatExactText(data.folderName));
    return body;
  }

  /**
   * Открывает корень Cal ID на PUBLIC и создаёт подпапку кейса через "+ New" → "Create folder";
   * id папки берётся из test-id её строки в таблице корня.
   */
  async createCaseFolder(): Promise<void> {
    await this.openRoute(data.routes.publicRoot);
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
    // POST возвращает пустое тело: id папки берётся из строки таблицы корня.
    const row = this.getFolderRow(data.folderName);
    await this.openRootAtRow('public', row);
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const folderId = /^ecu_folder_id_(\d+)$/.exec(testId)?.[1];
    if (!folderId) throw new Error(`Строка папки ${data.folderName} без id: ${testId}`);
    this.ownFolderId = Number(folderId);
  }

  /**
   * Удаляет подпапку, созданную этим прогоном: строка в корне PUBLIC → 3dot → "Delete" → "Delete".
   */
  async deleteOwnFolder(): Promise<void> {
    const folderId = this.ownFolderId;
    if (!this.isLoggedIn || folderId === undefined) return;
    const row = this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${folderId}"]`);
    await this.openRootAtRow('public', row);
    await this.waitFor(row);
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
    this.ownFolderId = undefined;
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по id через его вкладку INFO.
   */
  async deleteOwnProfile(): Promise<void> {
    const id = this.ownProfileId;
    if (!this.isLoggedIn || id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.ownProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM-файла, PUBLIC подпапка кейса создана и открыта.
   * Запись Cal ID из ответа списка подпапки, который запросило приложение, — эталон для 2.2.
   */
  async preparePublicSubfolderCase(): Promise<void> {
    await this.logIn();
    this.isLoggedIn = true;
    await this.saveEcmFile();
    await this.createCaseFolder();
    const { calId: record } = await this.openCaseSubfolder();
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Ответ ${data.api.publicList} без полной записи calId`);
    await this.checkEqual(record.calId, data.calId, 'запись Cal ID корневой папки кейса');
    this.caseCalIdRecord = record;
  }

  /**
   * Выполняет Cleanup: удаляет созданные прогоном профиль и подпапку и скачанный файл даже после ошибок.
   */
  async cleanUpPublicSubfolderCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteOwnProfile(),
      () => this.deleteOwnFolder(),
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
    if (!root || page.ownFolderId === undefined) throw new Error('Не подготовлена подпапка кейса');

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
    page.ownProfileId = id;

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
    const draftRow = page.getProfileRowById(id);
    await page.openRootAtRow('draft', draftRow);
    await page.checkElementCount(page.breadcrumbItems, 2, expected.inDraftRoot);
    await page.checkText(
      page.breadcrumbItems.first(),
      data.draftRootCrumbs.root,
      expected.inDraftRoot,
    );
    await page.checkText(page.breadcrumbLast, data.draftRootCrumbs.calId, expected.inDraftRoot);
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
      'профиль в ответе списка подпапки PUBLIC',
      expected.notInPublicFolder,
    );
    await page.checkElementCount(page.getProfileRowById(id), 0, expected.notInPublicFolder);
    await page.checkElementCount(page.getProfileRow(data.profileName), 0, expectedResult);
  }
}

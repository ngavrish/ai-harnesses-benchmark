import type { Locator, Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DRAFT_SUBFOLDER as data } from '../testdata/ecuProfileDraftSubfolder.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type DraftSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftSubfolderFixtures.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfileCreationPage['getVehicleValue']>[0];

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type DraftListBody = {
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

/** "+ New" → "Create ECU Profile" в подпапке DRAFT корневой папки Cal ID (кейс AA-900439-001). */
export class EcuProfileDraftSubfolderPage extends EcuProfileCreationPage {
  private subfolderId: number | undefined;

  private subfolderRecord: CalIdRecord | undefined;

  private createdProfileId: number | undefined;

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
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Открывает корневую папку Cal ID на вкладке DRAFT или её подпапку и читает ответ списка.
   * @param folderId Id подпапки; без него открывается корень Cal ID.
   * @returns Тело ответа списка папки.
   */
  async openDraftList(folderId?: number): Promise<DraftListBody> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше 15 с.
    const listed = this.startSlowResponseWait(
      data.api.draftList,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.draftList &&
          url.searchParams.get('folderId') === expectedFolder &&
          response.ok()
        );
      },
      data.listTimeoutMs,
    );
    const folderRoute = folderId === undefined ? '' : `/folder/${folderId}`;
    await this.openRoute(`${data.routes.draftRoot}${folderRoute}`);
    const body = (await (await listed()).json()) as DraftListBody;
    await this.waitFor(this.newButton);
    return body;
  }

  /**
   * Удаляет первую папку с указанным именем через 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param name Имя папки в текущей таблице.
   */
  async deleteFolderRow(name: string): Promise<void> {
    // Дубли от прерванных прогонов удаляются по одному: берём первую строку и ждём, пока строк станет меньше.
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
   * Удаляет из корня DRAFT папки кейса этого варианта вместе с их содержимым.
   */
  async deleteCaseFolders(): Promise<void> {
    const { folders = [] } = await this.openDraftList();
    const count = folders.filter(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    ).length;
    for (let index = 0; index < count; index += 1) await this.deleteFolderRow(data.folderName);
  }

  /**
   * Удаляет профили кейса этого варианта из корня Cal ID на вкладках PUBLIC и DRAFT (остатки прерванных прогонов).
   */
  async deleteLeftoverProfiles(): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      let { profiles = [] } = await this.openFolder(folder);
      let leftover = profiles.find((profile) => profile.name === data.profileName);
      while (leftover) {
        await this.deleteProfileRow(this.getProfileRowById(leftover.id));
        ({ profiles = [] } = await this.openFolder(folder));
        leftover = profiles.find((profile) => profile.name === data.profileName);
      }
    }
  }

  /**
   * Создаёт подпапку кейса в корне Cal ID на вкладке DRAFT через "+ New" → "Create folder".
   */
  async createCaseFolder(): Promise<void> {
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
    // POST возвращает пустое тело: id папки берётся из перезапрошенного списка корня.
    const listed = this.startSlowResponseWait(
      data.api.draftList,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.draftList &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      data.listTimeoutMs,
    );
    await this.click(this.getFolderModalButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание папки принято стендом');
    const { folders = [] } = (await (await listed()).json()) as DraftListBody;
    await this.waitFor(this.folderModal, 'detached');
    this.subfolderId =
      folders.find((folder) => folder.name === data.folderName && folder.parentId === null)?.id ??
      (await this.readListedFolderId(this.page, data.folderName));
    if (this.subfolderId === undefined)
      throw new Error(`В корне DRAFT ${data.calId} нет папки ${data.folderName}`);
  }

  /**
   * Открывает корневую папку Cal ID на вкладке DRAFT и запоминает её запись Cal ID — эталон пункта 2.2.
   */
  async openCalIdRoot(): Promise<void> {
    const { calId: record } = await this.openDraftList();
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Ответ ${data.api.draftList} без полной записи calId`);
    await this.checkEqual(record.calId, data.calId, 'запись Cal ID корневой папки кейса');
    this.subfolderRecord = record;
  }

  /**
   * Открывает подпапку кейса на вкладке DRAFT.
   */
  async openCaseSubfolder(): Promise<void> {
    if (this.subfolderId === undefined) throw new Error('Подпапка кейса не создана');
    await this.openDraftList(this.subfolderId);
    await this.checkUrl(
      this.page,
      new RegExp(`/draft/${data.calId}/folder/${this.subfolderId}(\\?|$)`),
    );
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, скачивание ECM-файла, подпапка кейса в DRAFT.
   */
  async prepareDraftSubfolderCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseFolders();
    await this.deleteLeftoverProfiles();
    await this.saveEcmFile();
    await this.openCalIdRoot();
    await this.createCaseFolder();
    await this.openCaseSubfolder();
  }

  /**
   * Удаляет созданный профиль из подпапки кейса через 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * Если id неизвестен или профиля в подпапке нет, убирает профиль кейса из корня PUBLIC и DRAFT
   * (содержимое подпапки удаляется вместе с ней).
   */
  async deleteCaseProfile(): Promise<void> {
    const id = this.createdProfileId;
    if (this.subfolderId === undefined) return;
    if (id === undefined) {
      await this.deleteLeftoverProfiles();
      return;
    }
    const { profiles = [] } = await this.openDraftList(this.subfolderId);
    if (profiles.some((profile) => profile.id === id))
      await this.deleteProfileRow(this.getProfileRowById(id));
    else await this.deleteLeftoverProfiles();
    this.createdProfileId = undefined;
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль, подпапку кейса и скачанный файл даже после ошибок.
   */
  async cleanUpDraftSubfolderCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteCaseProfile(),
      () => this.deleteCaseFolders(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900439-001: "+ New" → "Create ECU Profile" в подпапке DRAFT создаёт draft-профиль в этой подпапке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftProfileInSubfolder({
    draftSubfolderPage: page,
    expectedResult,
  }: DraftSubfolderFixtures): Promise<void> {
    const root = page.subfolderRecord;
    const folderId = page.subfolderId;
    if (!root || folderId === undefined) throw new Error('Не подготовлена подпапка кейса');

    // Шаги 1–2: "+ New" и "Create ECU Profile".
    await page.click(page.newButton);
    await page.trackMapConfigs();
    await page.click(page.getNewOption(data.createProfileOption));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.review),
      data.expected.reviewStep,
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
      await page.checkVisibility(page.getVehicleValue(field), data.expected.reviewStep);
    await page.checkElementCount(page.activeStepControls, 0, data.expected.reviewStep);
    for (const field of fields)
      await page.checkText(
        page.getVehicleValue(field),
        formatExactText(expectedValues[field]),
        data.expected.rootValues,
      );

    // Шаг 3: Next.
    await page.waitForMapConfigs();
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.name),
      data.expected.nameStep,
    );

    // Шаги 4–5: имя профиля и Next.
    await page.fill(page.activeStep.locator('input[formcontrolname="name"]'), data.profileName);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.upload));

    // Шаги 6–8: ECM-файл и "No" в "Is this file OEM?".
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
    // Id запоминается до проверок, чтобы Cleanup удалил профиль и при расхождении.
    page.createdProfileId = id;
    await page.checkUrl(
      page.page,
      new RegExp(`/draft/${data.calId}/.*profile/${id}/info`),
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

    // Проверка 15.2: исходная подпапка на вкладке DRAFT.
    const { profiles = [] } = await page.openDraftList(folderId);
    await page.checkContains(
      profiles.map((profile) => profile.id),
      id,
      'профиль в списке исходной подпапки DRAFT',
      data.expected.inSubfolder,
    );
    await page.checkVisibility(page.getProfileRowById(id), data.expected.inSubfolder);
    await page.checkText(
      page.getProfileRowById(id).locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

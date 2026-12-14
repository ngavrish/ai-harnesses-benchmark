import type { Locator } from '@playwright/test';
import { ECU_PROFILE_RENAME_FOLDER_NAME as data } from '../testdata/ecuProfileRenameFolderName.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileRenamePage } from './EcuProfileRenamePage.js';

type RenameFolderNameFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRenameFolderNameFixtures.js').test>[2]
>[0];

type ListedItem = { id: number; name: string };
type FullListBody = { profiles?: ListedItem[]; folders?: ListedItem[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA на вкладке PUBLIC: переименование ECU-профиля в имя
 * существующей папки той же корневой папки; подготовка и уборка кейса AA-900487-001.
 */
export class EcuProfileRenameFolderNamePage extends EcuProfileRenamePage {
  private signedIn = false;

  /** Идентификатор собственного public-профиля кейса, созданного в Preconditions. */
  private ownProfileId: number | undefined;

  /**
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.createFolderOption) });
  }

  /**
   * Находит открытое модальное окно (окна "Create folder" и удаления папки).
   * @returns Локатор содержимого окна.
   */
  get openModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.openModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Возвращает идентификатор профиля кейса, созданного в Preconditions.
   * @returns Идентификатор профиля.
   */
  get ownProfile(): number {
    return this.getKnownProfileId(this.ownProfileId, data.profileName);
  }

  /**
   * Находит кнопку подвала открытого модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getOpenModalButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Читает полный список корня Cal ID (профили и папки) из API стенда, минуя пагинацию таблицы.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Профили и папки корня.
   */
  async readFullList(kind: 'public' | 'draft'): Promise<FullListBody> {
    return (await this.fetchStandJson(data.api.buildFullList(kind))) as FullListBody;
  }

  /**
   * Создаёт папку кейса в корне Cal ID на PUBLIC: "+ New" → "Create folder" → имя → "Create".
   */
  async createCaseFolder(): Promise<void> {
    await this.openFolder('public');
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameInput, data.folderName);
    const created = this.startSlowResponseWait(
      data.api.createFolder,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder,
      data.apiTimeoutMs,
    );
    await this.click(this.getOpenModalButton(data.createButton));
    await this.checkEqual((await created()).ok(), true, 'создание папки принято стендом');
    await this.waitFor(this.openModal, 'detached');
  }

  /**
   * Создаёт собственный public-профиль кейса: "Copy" из 3dot вкладки "INFO" профиля "AAT-REAL pub 5"
   * без редактора (копия попадает в DRAFT) и публикация копии в корень Cal ID.
   */
  async createOwnProfile(): Promise<void> {
    const { profiles = [] } = await this.readFullList('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    const templateId = this.getKnownProfileId(template?.id, data.templateProfileName);
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}/profile/${templateId}/info`);
    await this.click(this.infoMenuButton);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    this.ownProfileId = await this.createCopy(data.profileName, templateId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
    await this.publishDraftProfile(this.ownProfile);
  }

  /**
   * Выполняет Preconditions: вход техником A, собственные папка и public-профиль в корне Cal ID,
   * открытие корня Cal ID на вкладке PUBLIC со строками профиля и папки.
   */
  async prepareFolderNameCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.createCaseFolder();
    await this.createOwnProfile();
    await this.openFolder('public');
    await this.waitFor(this.getProfileRowById(this.ownProfile));
    await this.waitFor(this.getFolderRow(data.folderName));
  }

  /**
   * Возвращает профилю кейса исходное имя: 3dot строки → "Rename" → исходное имя → "Save".
   * @param id Идентификатор профиля кейса.
   */
  async restoreProfileName(id: number): Promise<void> {
    await this.openFolder('public');
    await this.openRowMenu(id);
    await this.click(this.renameMenuItem);
    await this.fill(this.renameNameInput, data.profileName);
    await this.saveRename(id);
    await this.waitFor(this.renameModal, 'detached');
    await this.checkText(this.getProfileNameLink(id), formatExactText(data.profileName));
  }

  /**
   * Удаляет папку кейса из корня Cal ID: 3dot папки → "Delete" → "Delete" в окне подтверждения.
   */
  async deleteCaseFolder(): Promise<void> {
    await this.openFolder('public');
    const row = this.getFolderRow(data.folderName);
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.openModal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.apiTimeoutMs,
    );
    await this.click(this.getOpenModalButton(data.deleteOption));
    await this.checkEqual((await deleted()).ok(), true, 'удаление папки принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Выполняет Cleanup кейса: возвращает профилю исходное имя (если он переименован), затем удаляет
   * собственный профиль (из PUBLIC или DRAFT) и собственную папку кейса — только сущности этого прогона.
   */
  async restoreAndDeleteOwnData(): Promise<void> {
    if (!this.signedIn) return;
    const publicList = await this.readFullList('public');
    const publicProfile = (publicList.profiles ?? []).find(
      (profile) => profile.id === this.ownProfileId,
    );
    if (publicProfile) {
      if (publicProfile.name !== data.profileName) await this.restoreProfileName(publicProfile.id);
      await this.openFolder('public');
      await this.deleteProfileRow(this.getProfileRowById(publicProfile.id));
    } else {
      const { profiles = [] } = await this.readFullList('draft');
      const draft = profiles.find(
        (profile) => profile.id === this.ownProfileId && isRunName(profile.name),
      );
      if (draft) {
        await this.openFolder('draft');
        await this.deleteProfileRow(this.getProfileRowById(draft.id));
      }
    }
    const folder = (publicList.folders ?? []).find(
      (item) => item.name === data.folderName && isRunName(item.name),
    );
    if (folder) await this.deleteCaseFolder();
    this.ownProfileId = undefined;
  }

  /**
   * Сценарий AA-900487-001: профиль корня Cal ID переименовывается через 3dot → "Rename" в имя
   * существующей папки той же корневой папки; новое имя видно в таблице и на вкладке "INFO".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRenameToFolderName({
    renameFolderNamePage: page,
    expectedResult,
  }: RenameFolderNameFixtures): Promise<void> {
    const { expected, folderName } = data;
    const id = page.ownProfile;
    const folderRow = page.getFolderRow(folderName);

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с опцией "Rename".
    await page.openRowMenu(id);
    await page.checkVisibility(page.renameMenuItem, expected.menu);

    // Шаг 2: "Rename"; 2.1: модальное окно "RENAME PROFILE".
    await page.click(page.renameMenuItem);
    await page.checkVisibility(page.renameModalTitle, expected.modal);

    // Шаг 3: имя существующей папки; 3.1: поле "Name" содержит имя папки, которая есть в таблице.
    await page.fill(page.renameNameInput, folderName);
    await page.checkValue(page.renameNameInput, folderName, expected.nameEntered);
    await page.checkElementCount(folderRow, 1, expected.nameEntered);

    // Шаг 4: "Save"; 4.1: окно закрыто, в таблице профиль с именем папки (папка остаётся).
    await page.saveRename(id);
    await page.checkElementCount(page.renameModal, 0, expected.renamedInTable);
    await page.checkText(
      page.getProfileNameLink(id),
      formatExactText(folderName),
      expected.renamedInTable,
    );
    await page.checkElementCount(folderRow, 1, expected.renamedInTable);

    // Шаг 5: имя профиля в таблице; 5.1: вкладка "INFO" профиля с тем же именем.
    await page.click(page.getProfileNameLink(id));
    await page.checkUrl(
      page.page,
      new RegExp(`/wp/ecuProfile/list/public/${data.calId}/profile/${id}/info(\\?.*)?$`),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, /^\s*info\s*$/i, expected.infoOpened);
    await page.checkText(page.breadcrumbLast, formatExactText(folderName), expectedResult);
  }
}

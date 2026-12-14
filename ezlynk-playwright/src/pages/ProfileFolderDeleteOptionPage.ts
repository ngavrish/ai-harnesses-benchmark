import { test, type Locator } from '@playwright/test';
import {
  PROFILE_FOLDER_DELETE_OPTION as data,
  type FolderTab,
} from '../testdata/profileFolderDeleteOption.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type FolderDeleteOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderDeleteOptionFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Меню 3dot папок на вкладках PUBLIC и DRAFT первой папки Cal ID: опция "Delete". */
export class ProfileFolderDeleteOptionPage extends ProfileFolderCreationPage {
  /**
   * Находит кнопку 3dot в строке папки.
   * @param name Имя папки.
   * @returns Локатор кнопки 3dot.
   */
  getFolderMenuButton(name: string): Locator {
    return this.getFolderRow(name).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
  }

  /**
   * Открывает корень папки Cal ID на вкладке и дожидается её списка.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Папки корня из ответа API.
   */
  async openCalIdTab(tab: FolderTab): Promise<FolderListBody> {
    const listApi = data.buildListApi(tab);
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === listApi &&
        response.ok(),
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(data.buildRoute(tab));
    const response = await test.step(`Дождаться списка папки [путь=${listApi}]`, () => listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Создаёт папку в корне Cal ID на вкладке через "+ New" → "Create folder" (подготовка).
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param name Имя папки.
   */
  async createFolder(tab: FolderTab, name: string): Promise<void> {
    await this.openCalIdTab(tab);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/ecuProfileFolder' &&
        response.ok(),
    );
    await this.click(this.getFooterButton('Create'));
    await created;
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(name));
  }

  /**
   * Удаляет папки кейса этого варианта на обеих вкладках через 3dot → "Delete".
   */
  async deleteCaseFolders(): Promise<void> {
    for (const { tab, name } of data.folders) {
      const { folders = [] } = await this.openCalIdTab(tab);
      const count = folders.filter((folder) => folder.name === name).length;
      for (let index = 0; index < count; index += 1) await this.deleteFolder(name);
    }
  }

  /**
   * Закрывает дропдаун меню 3dot клавишей Escape (Cleanup).
   */
  async closeMenu(): Promise<void> {
    await this.press(this.page.locator('body'), 'Escape');
  }

  /**
   * Выполняет Preconditions: вход техником A, папки кейса на вкладках PUBLIC и DRAFT, старт на PUBLIC.
   */
  async prepareCaseFolders(): Promise<void> {
    await this.logIn();
    await this.deleteCaseFolders();
    for (const { tab, name } of data.folders) await this.createFolder(tab, name);
    await this.openCalIdTab('public');
  }

  /**
   * Сценарий AA-900311-001: hover и 3dot у public- и draft-папки, опция "Delete" в меню.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderDeleteOption({
    folderPage: page,
    expectedResult,
  }: FolderDeleteOptionFixtures): Promise<void> {
    const [publicFolder, draftFolder] = data.folders;

    // Шаг 1: наведение на public-папку, затем на draft-папку.
    for (const { tab, name } of data.folders) {
      await page.openCalIdTab(tab);
      await page.hover(page.getFolderRow(name));
      await page.checkVisibility(page.getFolderMenuButton(name), data.expected.menuButton);
    }

    // Шаг 2: кнопка 3dot у public-папки.
    await page.openCalIdTab(publicFolder.tab);
    await page.hover(page.getFolderRow(publicFolder.name));
    await page.click(page.getFolderMenuButton(publicFolder.name));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), data.expected.deleteOption);
    await page.closeMenu();

    // Шаг 2: кнопка 3dot у draft-папки.
    await page.openCalIdTab(draftFolder.tab);
    await page.hover(page.getFolderRow(draftFolder.name));
    await page.click(page.getFolderMenuButton(draftFolder.name));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), expectedResult);
  }
}

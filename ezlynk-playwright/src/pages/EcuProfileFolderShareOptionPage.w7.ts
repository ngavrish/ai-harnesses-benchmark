import { test, type Locator, type Response } from '@playwright/test';
import {
  ECU_PROFILE_FOLDER_SHARE_OPTION as data,
  type FolderTab,
} from '../testdata/ecuProfileFolderShareOption.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.w7.js';

type FolderShareOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFolderShareOptionFixtures.w7.js').test>[2]
>[0];

type TabListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Меню 3dot папок кейса AA-900312-001 на вкладках PUBLIC и DRAFT корня Cal ID. */
export class EcuProfileFolderShareOptionPage extends ProfileFolderCreationPage {
  /**
   * Находит кнопку 3dot в строке папки.
   * @param name Имя папки.
   * @returns Локатор иконки 3dot.
   */
  getFolderMenuButton(name: string): Locator {
    return this.getFolderRow(name).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
  }

  /**
   * Находит все пункты открытого контекстного меню.
   * @returns Локатор пунктов меню.
   */
  get menuItems(): Locator {
    return this.page.locator('app-context-menu-item');
  }

  /**
   * Ожидает GET списка корня Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Ответ API со списком корня.
   */
  waitForTabList(tab: FolderTab): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.formatListApi(tab) &&
          url.searchParams.get('folderId') === null &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает корень Cal ID на вкладке и дожидается его списка.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Папки корня из ответа API.
   */
  async openTab(tab: FolderTab): Promise<TabListBody> {
    const listed = this.waitForTabList(tab);
    await this.openRoute(data.formatRoute(tab));
    const response = await test.step(`Дождаться списка вкладки [вкладка=${tab}]`, () => listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as TabListBody;
  }

  /**
   * Создаёт папку кейса в корне Cal ID на вкладке через "+ New" → "Create folder".
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async createTabFolder(tab: FolderTab): Promise<void> {
    const name = data.folderNames[tab];
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder &&
        response.ok(),
    );
    const listed = this.waitForTabList(tab);
    await this.click(this.getFooterButton('Create'));
    await created;
    await test.step(`Дождаться списка вкладки [вкладка=${tab}]`, () => listed);
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(name));
  }

  /**
   * Удаляет все папки кейса этого варианта в корне Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async deleteTabFolders(tab: FolderTab): Promise<void> {
    const name = data.folderNames[tab];
    const { folders = [] } = await this.openTab(tab);
    const count = folders.filter((folder) => folder.name === name).length;
    for (let index = 0; index < count; index += 1) await this.deleteFolder(name);
  }

  /**
   * Удаляет папки кейса на обеих вкладках (Cleanup и уборка остатков).
   */
  async deleteShareOptionFolders(): Promise<void> {
    for (const tab of data.tabs) await this.deleteTabFolders(tab);
  }

  /**
   * Закрывает дропдаун меню 3dot клавишей Escape (Cleanup).
   */
  async closeFolderMenu(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, папка кейса на PUBLIC и на DRAFT.
   */
  async prepareShareOptionFolders(): Promise<void> {
    await this.logIn();
    for (const tab of data.tabs) {
      await this.deleteTabFolders(tab);
      await this.createTabFolder(tab);
    }
  }

  /**
   * Шаги 1–2 для одной папки: hover → 1.1 кнопка 3dot → клик → меню отрисовано до последнего пункта.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openFolderMenu(tab: FolderTab): Promise<void> {
    const name = data.folderNames[tab];
    await this.openTab(tab);
    await this.hover(this.getFolderRow(name));
    const menuButton = this.getFolderMenuButton(name);
    await this.checkVisibility(menuButton, data.expected.menuButton);
    await this.click(menuButton);
    await this.waitFor(this.getMenuItem(data.lastMenuOption));
  }

  /**
   * Сценарий AA-900312-001: "Share with technician" есть в меню 3dot public-папки и отсутствует у draft-папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderShareOption({
    folderPage: page,
    expectedResult,
  }: FolderShareOptionFixtures): Promise<void> {
    // Шаги 1–2, public-папка: hover, 3dot, опция присутствует.
    await page.openFolderMenu('public');
    await page.checkVisibility(page.getMenuItem(data.shareOption), data.expected.shareOption);

    // Шаги 1–2, draft-папка: hover, 3dot, опции нет среди полностью отрисованных пунктов.
    await page.openFolderMenu('draft');
    await page.checkPatternAbsent(
      (await page.menuItems.allInnerTexts()).join(' | '),
      new RegExp(data.shareOption, 'i'),
      'Пункты меню 3dot draft-папки',
      data.expected.shareOption,
    );
    await page.checkElementCount(page.getMenuItem(data.shareOption), 0, expectedResult);
  }
}

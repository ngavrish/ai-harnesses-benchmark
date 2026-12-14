import { test, type Locator, type Response } from '@playwright/test';
import {
  ECU_PROFILE_FOLDER_MOVE_OPTION as data,
  type FolderOptionCaseData,
  type FolderTab,
} from '../testdata/ecuProfileFolderMoveOption.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type FolderMoveOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFolderMoveOptionFixtures.js').test>[2]
>[0];

type TabListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/**
 * Меню 3dot папок кейса AA-900309-001 на вкладках PUBLIC и DRAFT корня Cal ID.
 * Базовый класс кейсов "опция X в меню 3dot у public- и draft-папки": наследник переопределяет caseData.
 */
export class EcuProfileFolderMoveOptionPage extends ProfileFolderCreationPage {
  /**
   * Возвращает данные кейса, которые различаются между кейсами про опции меню папки.
   * @returns Имена папок, проверяемая опция и тексты Expected results.
   */
  protected get caseData(): FolderOptionCaseData {
    return data;
  }

  /**
   * Находит кнопку 3dot в строке папки.
   * @param name Имя папки.
   * @returns Локатор иконки 3dot.
   */
  getFolderMenuButton(name: string): Locator {
    return this.getFolderRow(name).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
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
    const name = this.caseData.folderNames[tab];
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
   * Удаляет папки кейса текущего прогона в корне Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async deleteTabFolders(tab: FolderTab): Promise<void> {
    const name = this.caseData.folderNames[tab];
    const { folders = [] } = await this.openTab(tab);
    const count = folders.filter((folder) => folder.name === name && isRunName(folder.name)).length;
    for (let index = 0; index < count; index += 1) await this.deleteFolder(name);
  }

  /**
   * Удаляет папку кейса на PUBLIC (Cleanup).
   */
  async deletePublicFolder(): Promise<void> {
    await this.deleteTabFolders('public');
  }

  /**
   * Удаляет папку кейса на DRAFT (Cleanup).
   */
  async deleteDraftFolder(): Promise<void> {
    await this.deleteTabFolders('draft');
  }

  /**
   * Закрывает дропдаун меню 3dot клавишей Escape (Cleanup).
   */
  async closeFolderMenu(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }

  /**
   * Выполняет Preconditions: вход техником A, папка кейса на PUBLIC и на DRAFT той же папки Cal ID.
   */
  async prepareMoveOptionFolders(): Promise<void> {
    await this.logIn();
    for (const tab of data.tabs) {
      await this.openTab(tab);
      await this.createTabFolder(tab);
    }
  }

  /**
   * Шаги 1–2 для одной папки: hover → 1.1 кнопка 3dot → клик → меню отрисовано до последнего пункта.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openFolderMenu(tab: FolderTab): Promise<void> {
    const name = this.caseData.folderNames[tab];
    await this.openTab(tab);
    await this.hover(this.getFolderRow(name));
    const menuButton = this.getFolderMenuButton(name);
    await this.checkVisibility(menuButton, this.caseData.expected.menuButton);
    await this.click(menuButton);
    await this.waitFor(this.getMenuItem(data.lastMenuOption));
  }

  /**
   * Шаги 1–2 для public- и draft-папки: 1.1 кнопка 3dot у каждой, 2.1 опция кейса в каждом меню.
   * @param expectedResult Текст последнего пункта Expected results (2.1) для финальной проверки.
   */
  async checkFolderOption(expectedResult: string): Promise<void> {
    const option = this.caseData.menuOption;
    // Шаги 1–2, public-папка: hover, 1.1 кнопка 3dot, 2.1 опция кейса.
    await this.openFolderMenu('public');
    await this.checkVisibility(this.getMenuItem(option), this.caseData.expected.menuOption);
    await this.closeFolderMenu();

    // Шаги 1–2, draft-папка: hover, 1.1 кнопка 3dot, 2.1 опция кейса.
    await this.openFolderMenu('draft');
    await this.checkVisibility(this.getMenuItem(option), expectedResult);
  }

  /**
   * Сценарий AA-900309-001: "Move" есть в меню 3dot public-папки и draft-папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveOption({
    folderPage: page,
    expectedResult,
  }: FolderMoveOptionFixtures): Promise<void> {
    await page.checkFolderOption(expectedResult);
  }
}

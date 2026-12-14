import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_FOLDER_MOVE_OPTION as baseData } from '../testdata/ecuProfileFolderMoveOption.js';
import type { FolderOptionCaseData, FolderTab } from '../testdata/ecuProfileFolderMoveOption.js';
import {
  ECU_PROFILE_FOLDER_HEADER_MENU as data,
  FOLDER_HEADER_MENU_CASE_DATA,
} from '../testdata/ecuProfileFolderHeaderMenu.js';
import { EcuProfileFolderMoveOptionPage } from './EcuProfileFolderMoveOptionPage.js';

type FolderHeaderMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFolderHeaderMenuFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста пункта меню.
 * @param text Текст пункта.
 * @returns Регулярное выражение с допуском пробелов по краям.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Меню 3dot в заголовке страниц public- и draft-папки кейса AA-900315-001. */
export class EcuProfileFolderHeaderMenuPage extends EcuProfileFolderMoveOptionPage {
  /**
   * Возвращает данные кейса AA-900315-001 для общих методов создания и удаления папок.
   * @returns Имена папок и тексты Expected results.
   */
  protected override get caseData(): FolderOptionCaseData {
    return FOLDER_HEADER_MENU_CASE_DATA;
  }

  /**
   * Находит название страницы (заголовок папки).
   * @returns Локатор заголовка страницы.
   */
  get pageTitle(): Locator {
    return this.page.locator('.top-bar__title');
  }

  /**
   * Находит меню 3dot рядом с названием страницы папки.
   * @returns Локатор меню заголовка.
   */
  get headerMenu(): Locator {
    return this.page.locator('.top-bar__context-menu app-ecu-profile-folder-context-menu');
  }

  /**
   * Находит кнопку с иконкой 3dot рядом с названием страницы папки.
   * @returns Локатор иконки 3dot.
   */
  get headerMenuButton(): Locator {
    return this.headerMenu.locator('.dropdown-icon');
  }

  /**
   * Находит пункт открытого дропдауна меню 3dot заголовка по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getHeaderMenuItem(text: string): Locator {
    return this.headerMenu
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactPattern(text) });
  }

  /**
   * Находит пункт "ECU Profiles" бокового меню.
   * @returns Локатор пункта меню.
   */
  get ecuProfilesMenuItem(): Locator {
    return this.page.locator(`a.sidebar-item[href="${data.sidebarRoute}"]`);
  }

  /**
   * Находит вкладку "DRAFT (M)" раздела "ECU Profiles".
   * @returns Локатор вкладки.
   */
  get draftTab(): Locator {
    return this.page.locator(`a.tab[href="${data.draftTabRoute}"]`);
  }

  /**
   * Находит ячейку Cal ID кейса в таблице вкладки.
   * @returns Локатор ячейки Cal ID.
   */
  get calIdCell(): Locator {
    return this.page
      .locator('app-table-body app-table-body-row .calid-name')
      .filter({ hasText: formatExactPattern(baseData.calId) });
  }

  /**
   * Ожидает GET таблицы Cal ID вкладки DRAFT.
   * @returns Ответ API со списком Cal ID.
   */
  waitForDraftCalIdList(): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.draftTabListApi &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Выполняет Preconditions: вход техником A, папки кейса на PUBLIC и DRAFT, старт — корень Cal ID на PUBLIC.
   */
  async prepareHeaderMenuFolders(): Promise<void> {
    await this.prepareMoveOptionFolders();
    await this.openTab('public');
  }

  /**
   * Открывает папку кейса из таблицы корня Cal ID и дожидается её страницы.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openCaseFolder(tab: FolderTab): Promise<void> {
    const name = data.folderNames[tab];
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await this.checkUrl(this.page, new RegExp(`/list/${tab}/${baseData.calId}/folder/\\d+`));
    await this.waitFor(this.pageTitle.filter({ hasText: name }));
  }

  /**
   * Нажимает кнопку 3dot рядом с названием страницы и дожидается отрисовки дропдауна.
   */
  async openHeaderMenu(): Promise<void> {
    await this.click(this.headerMenuButton);
    await this.waitFor(this.getHeaderMenuItem(data.lastMenuOption));
  }

  /**
   * Открывает через UI вкладку DRAFT раздела "ECU Profiles" и папку того же Cal ID.
   */
  async openDraftCalIdFromMenu(): Promise<void> {
    await this.click(this.ecuProfilesMenuItem);
    await this.waitFor(this.draftTab);
    const tabListed = this.waitForDraftCalIdList();
    await this.click(this.draftTab);
    await test.step(`Дождаться списка Cal ID [путь=${data.draftTabListApi}]`, () => tabListed);
    const tab: FolderTab = 'draft';
    const rootListed = this.waitForTabList(tab);
    await this.click(this.calIdCell);
    await test.step(`Дождаться списка вкладки [вкладка=${tab}]`, () => rootListed);
    await this.waitFor(this.getFolderRow(data.folderNames.draft));
  }

  /**
   * Закрывает дропдаун меню 3dot заголовка кликом по названию страницы (Cleanup; Escape его не закрывает).
   */
  async closeHeaderMenu(): Promise<void> {
    if ((await this.headerMenu.locator('.dropdown-container').count()) === 0) return;
    await this.click(this.pageTitle);
    await this.waitFor(this.headerMenu.locator('.dropdown-container'), 'detached');
  }

  /**
   * Сценарий AA-900315-001: пункты меню 3dot заголовка public-папки и draft-папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderHeaderMenu({
    folderPage: page,
    expectedResult,
  }: FolderHeaderMenuFixtures): Promise<void> {
    // Шаг 1: открыть "AA-900315 public folder".
    await page.openCaseFolder('public');

    // Шаг 2: 3dot рядом с названием страницы.
    await page.openHeaderMenu();
    await page.checkVisibility(
      data.publicOptions.map((option) => page.getHeaderMenuItem(option)),
      data.expected.publicMenu,
    );
    await page.closeHeaderMenu();

    // Шаг 3: вкладка DRAFT, папка того же Cal ID и "AA-900315 draft folder".
    await page.openDraftCalIdFromMenu();
    await page.openCaseFolder('draft');

    // Шаг 4: 3dot рядом с названием страницы.
    await page.openHeaderMenu();
    await page.checkVisibility(
      data.draftOptions.map((option) => page.getHeaderMenuItem(option)),
      data.expected.draftMenu,
    );
    await page.checkElementCount(page.getHeaderMenuItem(data.shareOption), 0, expectedResult);
  }
}

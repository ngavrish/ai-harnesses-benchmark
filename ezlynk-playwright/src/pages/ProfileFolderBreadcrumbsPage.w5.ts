import { test, type Locator, type Response } from '@playwright/test';
import {
  PROFILE_FOLDER_BREADCRUMBS as data,
  type BreadcrumbsTab,
} from '../testdata/profileFolderBreadcrumbs.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.w5.js';

type FolderBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderBreadcrumbsFixtures.w5.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/**
 * Экранирует текст для вставки в регулярное выражение.
 * @param text Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatPatternText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Хлебные крошки вложенных папок первой папки Cal ID на вкладках PUBLIC и DRAFT. */
export class ProfileFolderBreadcrumbsPage extends ProfileFolderCreationPage {
  /** Название первой папки Cal ID таблицы вкладки PUBLIC; читается в Preconditions. */
  calId = '';

  /**
   * Находит блок хлебных крошек страницы.
   * @returns Локатор хлебных крошек.
   */
  get breadcrumbs(): Locator {
    return this.page.locator('app-breadcrumbs');
  }

  /**
   * Находит последнюю крошку (текущую страницу).
   * @returns Локатор последней крошки.
   */
  get lastCrumb(): Locator {
    return this.breadcrumbs.locator('[test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит крошку с названием Cal ID на странице вложенной папки.
   * @returns Локатор ссылки Cal ID.
   */
  get calIdCrumb(): Locator {
    return this.breadcrumbs.locator('a[test-id="breadcrumb_item_2"]');
  }

  /**
   * Находит пункт "ECU Profiles" бокового меню.
   * @returns Локатор пункта меню.
   */
  get ecuProfilesMenuItem(): Locator {
    return this.page.locator(`a.sidebar-item[href="${data.buildRoute('public')}"]`);
  }

  /**
   * Находит вкладку раздела "ECU Profiles".
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Локатор вкладки.
   */
  getTab(tab: BreadcrumbsTab): Locator {
    return this.page.locator(`a.tab[href="${data.buildRoute(tab)}"]`);
  }

  /**
   * Находит ячейку с названием Cal ID в таблице вкладки.
   * @param calId Cal ID; без него — первая строка таблицы.
   * @returns Локатор ячейки Cal ID.
   */
  getCalIdCell(calId?: string): Locator {
    const cells = this.page.locator('app-table-body app-table-body-row .calid-name');
    return calId
      ? cells.filter({ hasText: new RegExp(`^\\s*${formatPatternText(calId)}\\s*$`) })
      : cells.first();
  }

  /**
   * Ожидает GET списка таблицы Cal ID вкладки или корня папки Cal ID.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID; без него — таблица Cal ID вкладки.
   * @returns Ответ API со списком.
   */
  waitForTabList(tab: BreadcrumbsTab, calId?: string): Promise<Response> {
    const listApi = data.buildListApi(tab, calId);
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === listApi &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает корень папки Cal ID на вкладке по адресу и дожидается её списка (подготовка).
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Папки корня из ответа API.
   */
  async openCalIdTab(tab: BreadcrumbsTab): Promise<FolderListBody> {
    const listed = this.waitForTabList(tab, this.calId);
    await this.openRoute(data.buildRoute(tab, this.calId));
    const response =
      await test.step(`Дождаться списка папки [путь=${data.buildListApi(tab, this.calId)}]`, () =>
        listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Читает название первой папки Cal ID в таблице вкладки PUBLIC (Preconditions).
   */
  async readFirstCalId(): Promise<void> {
    const listed = this.waitForTabList('public');
    await this.openRoute(data.buildRoute('public'));
    await test.step(`Дождаться списка Cal ID [путь=${data.buildListApi('public')}]`, () => listed);
    const cell = this.getCalIdCell();
    await this.checkText(cell, /^\s*\S+\s*$/);
    this.calId = await test.step(`Прочитать первый Cal ID [локатор=${cell}]`, async () =>
      (await cell.innerText()).trim());
  }

  /**
   * Создаёт папку в корне Cal ID на вкладке через "+ New" → "Create folder" (подготовка).
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async createCaseFolder(tab: BreadcrumbsTab): Promise<void> {
    const name = data.folders[tab];
    await this.openCalIdTab(tab);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.createFolderApi &&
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
    if (!this.calId) return;
    for (const tab of ['public', 'draft'] as const) {
      const { folders = [] } = await this.openCalIdTab(tab);
      const count = folders.filter((folder) => folder.name === data.folders[tab]).length;
      for (let index = 0; index < count; index += 1) await this.deleteFolder(data.folders[tab]);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, папки кейса на PUBLIC и DRAFT, старт на корне Cal ID вкладки PUBLIC.
   */
  async prepareCaseFolders(): Promise<void> {
    await this.logIn();
    await this.readFirstCalId();
    await this.deleteCaseFolders();
    await this.createCaseFolder('public');
    await this.createCaseFolder('draft');
    await this.openCalIdTab('public');
  }

  /**
   * Открывает папку кейса из таблицы корня Cal ID и дожидается её хлебных крошек.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openCaseFolder(tab: BreadcrumbsTab): Promise<void> {
    const name = data.folders[tab];
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await this.waitFor(this.lastCrumb.filter({ hasText: name }));
  }

  /**
   * Нажимает Cal ID в хлебных крошках и дожидается списка корня Cal ID.
   * @param tab Вкладка открытой папки.
   */
  async clickCalIdCrumb(tab: BreadcrumbsTab): Promise<void> {
    const listed = this.waitForTabList(tab, this.calId);
    await this.click(this.calIdCrumb);
    await test.step(`Дождаться списка папки [путь=${data.buildListApi(tab, this.calId)}]`, () =>
      listed);
  }

  /**
   * Открывает вкладку DRAFT раздела "ECU Profiles" и папку того же Cal ID через UI.
   */
  async openDraftCalIdFromMenu(): Promise<void> {
    await this.click(this.ecuProfilesMenuItem);
    await this.waitFor(this.getTab('draft'));
    const tabListed = this.waitForTabList('draft');
    await this.click(this.getTab('draft'));
    await test.step(`Дождаться списка Cal ID [путь=${data.buildListApi('draft')}]`, () =>
      tabListed);
    const rootListed = this.waitForTabList('draft', this.calId);
    await this.click(this.getCalIdCell(this.calId));
    await test.step(`Дождаться списка папки [путь=${data.buildListApi('draft', this.calId)}]`, () =>
      rootListed);
    await this.waitFor(this.getFolderRow(data.folders.draft));
  }

  /**
   * Строит ожидаемый текст хлебных крошек: раздел, Cal ID и, если задано, имя папки — в этом порядке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folder Имя открытой папки.
   * @returns Регулярное выражение полного текста крошек.
   */
  buildCrumbsPattern(tab: BreadcrumbsTab, folder: string): RegExp {
    const parts = [data.sections[tab], this.calId, folder].map(formatPatternText);
    return new RegExp(`^\\s*${parts.join('\\s*')}\\s*$`);
  }

  /**
   * Строит ожидаемый адрес корня папки Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Регулярное выражение адреса без подпапки.
   */
  buildRootUrlPattern(tab: BreadcrumbsTab): RegExp {
    return new RegExp(`${formatPatternText(data.buildRoute(tab, this.calId))}(\\?|$)`);
  }

  /**
   * Сценарий AA-900313-001: крошки public- и draft-папки и возврат в корень Cal ID по крошке Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderBreadcrumbs({
    folderPage: page,
    expectedResult,
  }: FolderBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: открыть "AA-900313 public folder".
    await page.openCaseFolder('public');
    await page.checkText(
      page.breadcrumbs,
      page.buildCrumbsPattern('public', data.folders.public),
      data.expected.publicCrumbs,
    );

    // Шаг 2: Cal ID в хлебных крошках.
    await page.clickCalIdCrumb('public');
    await page.checkUrl(
      page.page,
      page.buildRootUrlPattern('public'),
      {},
      data.expected.publicRoot,
    );

    // Шаг 3: вкладка DRAFT, папка того же Cal ID и "AA-900313 draft folder".
    await page.openDraftCalIdFromMenu();
    await page.openCaseFolder('draft');
    await page.checkText(
      page.breadcrumbs,
      page.buildCrumbsPattern('draft', data.folders.draft),
      data.expected.draftCrumbs,
    );

    // Шаг 4: Cal ID в хлебных крошках.
    await page.clickCalIdCrumb('draft');
    await page.checkUrl(page.page, page.buildRootUrlPattern('draft'), {}, expectedResult);
  }
}

import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DELETE_RETURN as data } from '../testdata/ecuProfileDeleteReturn.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.js';

type DeleteReturnFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDeleteReturnFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };
type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/** Удаление ECU-профиля из таблицы вложенной Public-папки и с вкладки INFO (кейс AA-900541-001). */
export class EcuProfileDeleteReturnPage extends ProfileFolderMoveWithContentPage {
  /** Папка parent создана тестом (для Cleanup). */
  private ownParentCreated = false;
  /** Id вложенной Public-папки. */
  private nestedId = 0;
  /** Id первого профиля (во вложенной Public-папке). */
  private firstId = 0;
  /** Id второго профиля (в корне DRAFT). */
  private secondId = 0;
  /** Draft-копии, которые могут остаться в корне DRAFT (для Cleanup). */
  private readonly draftIds = new Set<number>();

  /**
   * Находит заголовок окна удаления профиля.
   * @returns Локатор заголовка "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна удаления профиля.
   * @returns Локатор кнопки.
   */
  get deleteModalButton(): Locator {
    return this.getModalButton('app-delete-ecu-item-modal', data.deleteOption);
  }

  /**
   * Находит последнюю крошку breadcrumbs.
   * @returns Локатор последней крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит кнопку 3dot в строке профиля таблицы.
   * @param name Имя профиля.
   * @returns Локатор кнопки 3dot.
   */
  getProfileMenuButton(name: string): Locator {
    return this.getProfileRow(name).locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Запускает ожидание GET списка папки Cal ID.
   * @param pathname Путь API списка (public или draft).
   * @param folderId Id подпапки; без него — корень.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startListWait(pathname: string, folderId?: number): () => Promise<Response> {
    return this.startSlowResponseWait(pathname, (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === pathname &&
        url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
        response.ok()
      );
    });
  }

  /**
   * Запускает ожидание DELETE /api/ecuProfileItems/delete.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDeleteWait(): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
  }

  /**
   * Читает полный список профилей папки Cal ID через API стенда (без порций таблицы).
   * @param pathname Путь API списка (public или draft).
   * @param folderId Id подпапки; без него — корень.
   * @returns Id профилей папки.
   */
  async readProfileIds(pathname: string, folderId?: number): Promise<number[]> {
    const folder = folderId === undefined ? '' : `&folderId=${folderId}`;
    const url = new URL(`${pathname}?${data.api.fullListQuery}${folder}`, this.page.url()).href;
    return test.step(`Прочитать профили папки [путь=${pathname}, папка=${folderId ?? 'root'}]`, async () => {
      const response = await this.page.request.get(url, { timeout: data.slowRequestTimeoutMs });
      if (!response.ok()) throw new Error(`Список ${pathname}: HTTP ${response.status()}`);
      const { profiles = [] } = (await response.json()) as ProfileListBody;
      return profiles.map((profile) => profile.id);
    });
  }

  /**
   * Прокручивает таблицу текущей папки к последней строке, пока строка профиля не отрисуется (порции по 15).
   * @param name Имя профиля.
   */
  async scrollToProfileRow(name: string): Promise<void> {
    const row = this.getProfileRow(name);
    const rows = this.page.locator('app-table-body app-table-body-row');
    await test.step(`Прокрутить таблицу до строки профиля [имя=${name}]`, () =>
      expect(async () => {
        if (!(await row.count())) {
          await rows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, data.wheelStepPx);
        }
        await expect(row).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: data.revealTimeoutMs }));
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Открывает таблицу корня DRAFT Cal ID и дожидается её списка.
   */
  async openDraftRoot(): Promise<void> {
    const listed = this.startListWait(data.api.draftList);
    await this.openRoute(data.routes.draftRoot);
    await listed();
    await this.waitFor(this.page.locator('app-table-body app-table-body-row').first());
  }

  /**
   * Выполняет Preconditions: вход техником A; своя папка parent → nested в PUBLIC Cal ID; первый профиль
   * (копия "AAT-REAL pub 5") опубликован в nested; второй профиль (копия) в корне DRAFT;
   * стартовая страница — таблица nested с первым профилем.
   */
  async prepareDeleteProfiles(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.parentFolderName);
    this.ownParentCreated = true;
    await this.scrollToFolderRow(data.parentFolderName);
    const parentId = await this.openFolderByName(data.parentFolderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.nestedFolderName);
    const { folders = [] }: FolderListBody = await this.submitFolder(parentId);
    await this.waitFor(this.modal, 'detached');
    const nested = folders.find((folder) => folder.name === data.nestedFolderName);
    if (!nested) throw new Error(`В папке ${data.parentFolderName} нет ${data.nestedFolderName}`);
    this.nestedId = nested.id;

    this.firstId = await this.createProfileCopy(data.firstProfileName);
    this.draftIds.add(this.firstId);
    await this.publishToFolder(
      this.firstId,
      [data.parentFolderName, data.nestedFolderName],
      this.nestedId,
    );
    this.draftIds.delete(this.firstId);
    this.secondId = await this.createProfileCopy(data.secondProfileName);
    this.draftIds.add(this.secondId);

    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.parentFolderName);
    await this.openFolderByName(data.parentFolderName);
    await this.openFolderByName(data.nestedFolderName);
    await this.waitFor(this.getProfileRow(data.firstProfileName));
    // Кнопки строк игнорируют клик, пока таблица догружает данные.
    await test.step(`Дождаться загрузки таблицы папки [состояние=${'networkidle'}]`, () =>
      this.page.waitForLoadState('networkidle', { timeout: data.slowRequestTimeoutMs }));
  }

  /**
   * Выполняет Cleanup: удаляет свою папку parent (с содержимым) и оставшиеся в DRAFT свои копии.
   */
  async deleteCaseData(): Promise<void> {
    if (this.ownParentCreated) {
      await this.openCalIdRoot();
      await this.scrollToFolderRow(data.parentFolderName);
      await this.deleteFolder(data.parentFolderName);
      this.ownParentCreated = false;
    }
    if (!this.draftIds.size) return;
    const existing = await this.readProfileIds(data.api.draftList);
    for (const id of [...this.draftIds]) {
      if (existing.includes(id)) await this.deleteDraftProfile(id);
      this.draftIds.delete(id);
    }
  }

  /**
   * Сценарий AA-900541-001: удаление первого профиля из таблицы вложенной Public-папки и второго — с его
   * вкладки INFO, открытой из таблицы корня DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeleteReturn({
    profilePage: page,
    expectedResult,
  }: DeleteReturnFixtures): Promise<void> {
    const { expected } = data;
    const firstRow = page.getProfileRow(data.firstProfileName);
    const secondRow = page.getProfileRow(data.secondProfileName);
    const deleteItem = page.getMenuItem(data.deleteOption);

    // Шаг 1: 3dot в строке первого профиля.
    await page.hover(firstRow);
    await page.click(page.getProfileMenuButton(data.firstProfileName));
    await page.checkVisibility(deleteItem, expected.firstMenu);

    // Шаг 2: опция "Delete".
    await page.click(deleteItem);
    await page.checkText(page.deleteModalTitle, data.deleteModalTitle, expected.firstModal);

    // Шаг 3: "Delete" в окне "DELETE 1 ITEM".
    const firstDeleted = page.startDeleteWait();
    await page.click(page.deleteModalButton);
    await page.checkEqual(
      (await firstDeleted()).ok(),
      true,
      'удаление первого профиля',
      expected.tableUpdated,
    );
    await page.checkElementCount(page.deleteModalTitle, 0, expected.tableUpdated);
    await page.checkUrl(
      page.page,
      data.routes.buildFolderUrl(page.nestedId),
      {},
      expected.tableUpdated,
    );
    await page.checkText(page.lastCrumb, data.nestedFolderName, expected.tableUpdated);
    await page.checkElementCount(firstRow, 0, expected.tableUpdated);
    const nestedIds = await page.readProfileIds(data.api.publicList, page.nestedId);
    await page.checkEqual(
      nestedIds.includes(page.firstId),
      false,
      'первый профиль в списке вложенной папки',
      expected.tableUpdated,
    );

    // Шаг 4: вкладка INFO второго профиля из таблицы корня DRAFT.
    await page.openDraftRoot();
    await page.scrollToProfileRow(data.secondProfileName);
    await page.click(secondRow.locator('.profile-name-link'));
    await page.checkUrl(
      page.page,
      data.routes.buildDraftInfoUrl(page.secondId),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTabText, expected.infoOpened);
    await page.checkText(page.lastCrumb, data.secondProfileName, expected.infoOpened);

    // Шаг 5: 3dot вкладки INFO.
    await page.waitFor(page.infoMenuButton);
    // Кнопка 3dot игнорирует клик, пока страница профиля догружает данные.
    await test.step(`Дождаться загрузки страницы профиля [состояние=${'networkidle'}]`, () =>
      page.page.waitForLoadState('networkidle', { timeout: data.slowRequestTimeoutMs }));
    await page.click(page.infoMenuButton);
    await page.checkVisibility(deleteItem, expected.secondMenu);

    // Шаг 6: опция "Delete".
    await page.click(deleteItem);
    await page.checkText(page.deleteModalTitle, data.deleteModalTitle, expected.secondModal);

    // Шаг 7: "Delete" в окне "DELETE 1 ITEM".
    const secondDeleted = page.startDeleteWait();
    const draftListed = page.startListWait(data.api.draftList);
    await page.click(page.deleteModalButton);
    await page.checkEqual(
      (await secondDeleted()).ok(),
      true,
      'удаление второго профиля',
      expected.draftRootOpened,
    );
    page.draftIds.delete(page.secondId);
    await draftListed();
    await page.checkElementCount(page.deleteModalTitle, 0, expected.draftRootOpened);
    await page.checkUrl(page.page, data.routes.draftRootUrl, {}, expected.draftRootOpened);
    await page.checkText(page.lastCrumb, data.calId, expected.draftRootOpened);
    await page.checkVisibility(
      page.page.locator('app-table-body app-table-body-row').first(),
      expected.draftRootOpened,
    );
    await page.checkElementCount(secondRow, 0, expected.draftRootOpened);
    const draftIds = await page.readProfileIds(data.api.draftList);
    await page.checkEqual(
      draftIds.includes(page.secondId),
      false,
      'второй профиль в списке корня DRAFT',
      expectedResult,
    );
  }
}

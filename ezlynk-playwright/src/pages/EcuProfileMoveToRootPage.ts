import type { Locator, Response } from '@playwright/test';
import { ECU_PROFILE_MOVE_TO_ROOT as data } from '../testdata/ecuProfileMoveToRoot.js';
import { EcuProfileDraftMoveNestedPage } from './EcuProfileDraftMoveNestedPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type MoveToRootFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMoveToRootFixtures.js').test>[2]
>[0];

type ListedItem = { id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка PUBLIC Cal ID F_SUPERDUTY_1112_67LCA: подпапка "AAT-REAL Folder with content", корень Cal ID,
 * меню 3dot строки "AAT-REAL pub 3" и окно "MOVE 1 ITEM TO"; подготовка и уборка кейса AA-900475-001.
 */
export class EcuProfileMoveToRootPage extends EcuProfileDraftMoveNestedPage {
  /** Идентификатор профиля "AAT-REAL pub 3". */
  private pub3Id: number | undefined;

  /** Вход выполнен: уборке есть что проверять. */
  private pub3SessionReady = false;

  /**
   * Возвращает идентификатор профиля "AAT-REAL pub 3".
   * @returns Идентификатор профиля.
   */
  get pub3ProfileId(): number {
    if (this.pub3Id === undefined) throw new Error(`Нет профиля ${data.profileName}`);
    return this.pub3Id;
  }

  /**
   * Находит строку профиля "AAT-REAL pub 3" в таблице текущей папки.
   * @returns Локатор строки.
   */
  get profileRow(): Locator {
    return this.getProfileRowById(this.pub3ProfileId);
  }

  /**
   * Находит кнопку 3dot профиля на его вкладке INFO.
   * @returns Локатор кнопки.
   */
  get infoMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит исходную подпапку "AAT-REAL Folder with content" в дереве окна перемещения.
   * @returns Локатор узла дерева.
   */
  get subfolderTreeItem(): Locator {
    return this.getTreeItem(data.subfolderName);
  }

  /**
   * Открывает корень Cal ID или Public-подпапку и дожидается списка её содержимого.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID на вкладке PUBLIC.
   * @returns Профили открытой папки.
   */
  async openPublicFolder(folderId?: number): Promise<ListedItem[]> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    const listed = this.startSlowResponseWait(
      data.api.publicList,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === expectedFolder
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(
      folderId === undefined ? data.routes.publicRoot : data.routes.buildPublicFolder(folderId),
    );
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список папки PUBLIC получен');
    await this.waitFor(this.newButton);
    const { profiles = [] } = (await response.json()) as { profiles?: ListedItem[] };
    return profiles;
  }

  /**
   * Нажимает "Move" окна перемещения и дожидается ответа стенда о перемещении профиля.
   */
  async submitMoveDialog(): Promise<void> {
    const path = data.api.buildMoveToFolderPath(this.pub3ProfileId);
    const moved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase().startsWith(path),
      data.apiTimeoutMs,
    );
    await this.click(this.activeMoveButton);
    await this.checkEqual((await moved()).ok(), true, 'перемещение профиля принято стендом');
    await this.waitFor(this.moveModalTitle, 'detached');
  }

  /**
   * Возвращает профиль в подпапку с его вкладки INFO: 3dot → "Move" → подпапка → "Move".
   * Родительская папка подпапки в дереве окна из корня свёрнута — раскрывает её.
   */
  async submitMoveBackToSubfolder(): Promise<void> {
    await this.openRoute(data.routes.buildPublicInfo(this.pub3ProfileId));
    await this.click(this.infoMenuButton);
    await this.click(this.moveMenuItem);
    const collapser = this.getTreeItem(data.subfolderParentName).locator(
      '.item-state .icon-dropdown-icon-collapsed',
    );
    await this.waitFor(this.subfolderTreeItem.or(collapser));
    if (!(await this.subfolderTreeItem.isVisible())) await this.click(collapser);
    await this.click(this.subfolderTreeItem.locator('.item-name').first());
    await this.checkClass(this.subfolderTreeItem, /\bselected\b/);
    await this.submitMoveDialog();
  }

  /**
   * Возвращает профиль в подпапку, если его нет в списке подпапки (прерванный прогон или шаг 4).
   * Подпапка маленькая: её список приходит одной порцией.
   */
  async restoreProfileToSubfolder(): Promise<void> {
    if (!this.pub3SessionReady || this.pub3Id === undefined) return;
    const inSubfolder = await this.openPublicFolder(this.subfolderId);
    if (inSubfolder.some((profile) => profile.id === this.pub3Id)) return;
    await this.submitMoveBackToSubfolder();
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль "AAT-REAL pub 3" в подпапке
   * "AAT-REAL Folder with content"; стартовая страница — таблица подпапки на вкладке PUBLIC.
   */
  async prepareMoveToRootCase(): Promise<void> {
    await this.logIn();
    this.pub3SessionReady = true;
    this.findSubfolderId();
    this.pub3Id = this.getKnownProfileId(findSeededProfile(data.profileName)?.id, data.profileName);
    await this.restoreProfileToSubfolder();
    await this.openPublicFolder(this.subfolderId);
    await this.waitFor(this.profileRow);
  }

  /**
   * Сценарий AA-900475-001: public-профиль "AAT-REAL pub 3" перемещается из подпапки
   * "AAT-REAL Folder with content" в корень того же Cal ID через 3dot → "Move" → окно "MOVE 1 ITEM TO".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMoveToCalIdRoot({
    moveToRootPage: page,
    expectedResult,
  }: MoveToRootFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с "Move".
    await page.openRowMenu(page.pub3ProfileId);
    await page.checkVisibility(page.moveMenuItem, expected.menu);

    // Шаг 2: "Move"; 2.1: окно, исходная подпапка выбрана, "Move" неактивна.
    await page.click(page.moveMenuItem);
    await page.checkVisibility(page.moveModalTitle, expected.modal);
    await page.checkClass(page.subfolderTreeItem, /\bselected\b/, expected.modal);
    await page.checkVisibility(page.getTreeTick(page.subfolderTreeItem), expected.modal);
    await page.checkClass(page.moveButton, /\bdisabled\b/, expected.modal);

    // Шаг 3: корневая папка Cal ID; 3.1: галочка у неё, "Move" активна.
    await page.click(page.moveTreeRoot.locator('.item-name').first());
    await page.checkText(
      page.moveTreeRoot.locator('.item-name').first(),
      formatExactText(data.calId),
      expected.rootSelected,
    );
    await page.checkClass(page.moveTreeRoot, /\bselected\b/, expected.rootSelected);
    await page.checkVisibility(page.getTreeTick(page.moveTreeRoot), expected.rootSelected);
    await page.checkVisibility(page.activeMoveButton, expected.rootSelected);

    // Шаг 4: "Move"; 4.1: окно закрыто.
    await page.submitMoveDialog();
    await page.checkElementCount(page.moveModalTitle, 0, expected.closed);

    // 4.2: профиля нет в подпапке, он в корне Cal ID на вкладке PUBLIC.
    await page.checkElementCount(page.profileRow, 0, expectedResult);
    const subfolder = await page.openPublicFolder(page.subfolderId);
    await page.checkEqual(
      subfolder.some((profile) => profile.id === page.pub3ProfileId),
      false,
      'профиль в списке исходной подпапки',
      expectedResult,
    );
    await page.openPublicFolder();
    await page.checkUrl(page.page, data.routes.publicRootUrl, {}, expectedResult);
    await page.checkText(page.breadcrumbItems.first(), data.publicBreadcrumb, expectedResult);
    await page.checkText(page.breadcrumbLast, formatExactText(data.calId), expectedResult);
    await page.scrollToListRow(page.getProfileNameLink(page.pub3ProfileId));
    await page.checkText(
      page.getProfileNameLink(page.pub3ProfileId),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}

import type { Locator, Page, Response } from '@playwright/test';
import { ECU_PROFILE_MOVE_SHARED as data } from '../testdata/ecuProfileMoveShared.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w2.js';
import { EcuProfileRenamePage } from './EcuProfileRenamePage.js';

type MoveSharedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMoveSharedFixtures.js').test>[2]
>[0];

type ListedItem = { id: number; name: string };
type FolderListBody = { profiles?: ListedItem[]; folders?: ListedItem[] };

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA и Public-подпапка техника A: перемещение расшаренного технику B
 * профиля через 3dot строки → "Move" → окно "MOVE 1 ITEM TO"; подготовка и уборка кейса AA-900494-001.
 */
export class EcuProfileMoveSharedPage extends EcuProfileRenamePage {
  /** Папка "Create folder", визард "NEW SHARE" и окно перемещения в той же сессии техника A. */
  readonly sharer: EcuProfileNewSharePage;

  private signedIn = false;

  /** Идентификатор собственного расшариваемого профиля кейса. */
  private sharedProfileId: number | undefined;

  /** Идентификатор собственной Public-подпапки кейса. */
  private targetFolderId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.sharer = new EcuProfileNewSharePage(page, repeatIndex);
  }

  /**
   * Возвращает идентификатор расшариваемого профиля кейса.
   * @returns Идентификатор профиля.
   */
  get sharedProfile(): number {
    return this.getKnownProfileId(this.sharedProfileId, data.profileName);
  }

  /**
   * Возвращает идентификатор Public-подпапки кейса.
   * @returns Идентификатор папки.
   */
  get targetFolder(): number {
    if (this.targetFolderId === undefined) throw new Error(`Нет папки ${data.folderName}`);
    return this.targetFolderId;
  }

  /**
   * Находит строку расшариваемого профиля в таблице текущей папки.
   * @returns Локатор строки.
   */
  get sharedProfileRow(): Locator {
    return this.getProfileRowById(this.sharedProfile);
  }

  /**
   * Находит пункт "Move" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get moveMenuItem(): Locator {
    return this.getMenuItem(data.moveOption);
  }

  /**
   * Находит узел Public-подпапки кейса в дереве окна "MOVE 1 ITEM TO".
   * @returns Локатор узла дерева.
   */
  get targetTreeItem(): Locator {
    return this.sharer.findTreeFolder(data.folderName);
  }

  /**
   * Находит иконку галочки узла дерева окна перемещения.
   * @param item Узел дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Читает полный список папки Cal ID (профили и папки) из API стенда, минуя пагинацию таблицы.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили и папки.
   */
  async readFullList(kind: 'public' | 'draft', folderId?: number): Promise<FolderListBody> {
    return (await this.fetchStandJson(data.api.buildFullList(kind, folderId))) as FolderListBody;
  }

  /**
   * Открывает корень Cal ID или Public-подпапку и дожидается ответа её списка.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили открытой папки из ответа списка.
   */
  async openPublicFolder(folderId?: number): Promise<ListedItem[]> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    const listed = this.startSlowResponseWait(
      data.api.list,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('folderId') === expectedFolder
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(
      folderId === undefined ? data.routes.calIdRoot : data.routes.buildFolder(folderId),
    );
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список папки PUBLIC получен');
    await this.waitFor(this.sharer.newButton);
    const { profiles = [] } = (await response.json()) as FolderListBody;
    return profiles;
  }

  /**
   * Создаёт Public-подпапку кейса в корне Cal ID через "+ New" → "Create folder".
   */
  async createTargetFolder(): Promise<void> {
    await this.sharer.openCalIdRoot();
    await this.sharer.createCaseFolder(data.folderName);
    const created = ((await this.readFullList('public')).folders ?? []).filter(
      (folder) => folder.name === data.folderName,
    );
    const folder = created[0];
    if (created.length !== 1 || !folder)
      throw new Error(`Папок "${data.folderName}" в корне Cal ID: ${created.length}`);
    this.targetFolderId = folder.id;
  }

  /**
   * Создаёт собственный public-профиль кейса: "Copy" из 3dot вкладки "INFO" профиля "AAT-REAL pub 5"
   * без редактора (копия попадает в DRAFT) и публикация копии в корень Cal ID.
   */
  async createSharedProfile(): Promise<void> {
    const { profiles = [] } = await this.readFullList('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    const templateId = this.getKnownProfileId(template?.id, data.templateProfileName);
    await this.openRoute(data.routes.buildInfo(templateId));
    await this.click(this.infoMenuButton);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    this.sharedProfileId = await this.createCopy(data.profileName, templateId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
    await this.publishDraftProfile(this.sharedProfile);
  }

  /**
   * Шарит профиль кейса технику B: INFO → 3dot → "Share with technician" → Email → "Next" → Cal ID →
   * "Next" → профиль отмечен → "Next" → "Add uses:" → "Share".
   */
  async submitRecipientShare(): Promise<void> {
    const { sharer } = this;
    sharer.recipientEmail = data.recipientEmail;
    await sharer.openProfileInfo(this.sharedProfile);
    await sharer.openShareWizard();
    await sharer.fillTechnicianEmail(sharer.recipientEmail);
    await sharer.waitFor(sharer.nextButton.and(this.page.locator(':not(.disabled)')));
    await sharer.submitNextStep('GET', shareData.api.availableCalIds);
    await sharer.click(sharer.getCalIdItem(data.calId));
    await sharer.submitNextStep('POST', shareData.api.availableProfiles);
    // Визард открыт с INFO профиля кейса: профиль отмечен по умолчанию.
    const row = sharer.getTreeProfile(data.profileName);
    await sharer.scrollToRow(row);
    await sharer.checkClass(row, data.checkedClass);
    await sharer.submitNextStep('POST', shareData.api.uses);
    await sharer.fill(sharer.getAddUsesInput(data.rateTag), data.addUses);
    await sharer.submitShareCreation();
    await sharer.waitFor(sharer.wizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, Public-подпапка кейса, собственный public-профиль в корне Cal ID
   * и его шара технику B.
   */
  async prepareSharedProfile(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.createTargetFolder();
    await this.createSharedProfile();
    await this.submitRecipientShare();
  }

  /**
   * Открывает стартовую страницу кейса — таблицу корневой Public-папки Cal ID со строкой профиля.
   */
  async openStartPage(): Promise<void> {
    await this.openPublicFolder();
    await this.waitFor(this.sharedProfileRow);
  }

  /**
   * Нажимает активную "Move" окна перемещения и дожидается ответа стенда и закрытия окна.
   */
  async submitMoveDialog(): Promise<void> {
    const path = data.api.buildMoveToFolder(this.sharedProfile);
    const moved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase().startsWith(path),
      data.apiTimeoutMs,
    );
    await this.click(this.sharer.moveSubmitButton);
    await this.checkEqual((await moved()).ok(), true, 'перемещение профиля принято стендом');
    await this.waitFor(this.sharer.moveModalTitle, 'detached');
  }

  /**
   * Cleanup кейса: в Public-подпапке 3dot строки профиля → "Move" → корневая папка Cal ID → "Move".
   */
  async submitMoveBackToRoot(): Promise<void> {
    await this.openPublicFolder(this.targetFolder);
    await this.openRowMenu(this.sharedProfile);
    await this.click(this.moveMenuItem);
    const root = this.sharer.moveTreeRoot;
    await this.click(root.locator('.item-name').first());
    await this.checkClass(root, data.selectedClass);
    await this.submitMoveDialog();
    // Стенд перезапрашивает список подпапки с задержкой: ждём ухода строки до следующей навигации.
    await this.waitFor(this.sharedProfileRow, 'detached');
  }

  /**
   * Выполняет Cleanup: возвращает профиль в корень Cal ID (если он в подпапке), затем удаляет
   * собственный профиль (вместе с ним снимается шара технику B) и собственную подпапку — только
   * сущности этого прогона.
   */
  async restoreAndDeleteOwnData(): Promise<void> {
    if (!this.signedIn) return;
    const id = this.sharedProfileId;
    if (id !== undefined && this.targetFolderId !== undefined) {
      const inFolder = (await this.readFullList('public', this.targetFolderId)).profiles ?? [];
      if (inFolder.some((profile) => profile.id === id)) await this.submitMoveBackToRoot();
    }
    if (id !== undefined) {
      for (const kind of ['public', 'draft'] as const) {
        const own = ((await this.readFullList(kind)).profiles ?? []).find(
          (profile) => profile.id === id && isRunName(profile.name),
        );
        if (!own) continue;
        if (kind === 'public') await this.openPublicFolder();
        else await this.openFolder('draft');
        await this.deleteProfileRow(this.getProfileRowById(id));
      }
    }
    const folders = ((await this.readFullList('public')).folders ?? []).filter(
      (folder) => folder.name === data.folderName && isRunName(folder.name),
    );
    for (const folder of folders) {
      await this.sharer.openCalIdRoot();
      await this.sharer.deleteFolderWithMenu(folder.id);
    }
    this.sharedProfileId = undefined;
    this.targetFolderId = undefined;
  }

  /**
   * Сценарий AA-900494-001: техник A перемещает расшаренный профиль из корня Cal ID в Public-подпапку;
   * у техника B профиль остаётся в корневой Public-папке Cal ID.
   * @param fixtures Стартовая страница техника A, сессия техника B и текст ожидаемого результата.
   */
  static async checkMoveKeepsRecipientRoot({
    moveSharedPage: page,
    moveSharedRecipient: recipient,
    expectedResult,
  }: MoveSharedFixtures): Promise<void> {
    const { expected } = data;
    const id = page.sharedProfile;
    const folderId = page.targetFolder;
    const { sharer } = page;

    // Шаг 1: 3dot в строке расшаренного профиля; 1.1: дропдаун с опцией "Move".
    await page.openRowMenu(id);
    await page.checkVisibility(page.moveMenuItem, expected.menu);

    // Шаг 2: "Move"; 2.1: модальное окно "MOVE 1 ITEM TO".
    await page.click(page.moveMenuItem);
    await page.checkVisibility(sharer.moveModalTitle, expected.modal);
    await page.checkText(sharer.moveModalTitle, data.moveModalTitle, expected.modal);

    // Шаг 3: Public-подпапка; 3.1: у неё галочка, кнопка "Move" активна.
    await page.click(page.targetTreeItem.locator('.item-name').first());
    await page.checkClass(page.targetTreeItem, data.selectedClass, expected.folderSelected);
    await page.checkVisibility(page.getTreeTick(page.targetTreeItem), expected.folderSelected);
    await page.checkVisibility(sharer.moveSubmitButton, expected.folderSelected);

    // Шаг 4: "Move"; 4.1: окно закрыто, профиль в выбранной Public-подпапке.
    await page.submitMoveDialog();
    await page.checkElementCount(sharer.moveModal, 0, expected.moved);
    // Стенд перезапрашивает список корня с задержкой: ждём ухода строки до следующей навигации.
    await page.waitFor(page.sharedProfileRow, 'detached');
    const inFolder = await page.openPublicFolder(folderId);
    await page.checkContains(
      inFolder.map((profile) => profile.id),
      id,
      'профиль в списке Public-подпапки владельца',
      expected.moved,
    );
    await page.checkVisibility(page.sharedProfileRow, expected.moved);

    // Шаг 5: корневая Public-папка Cal ID в сессии техника B; 5.1: профиль по-прежнему там.
    const recipientRoot = await recipient.openCalIdRoot();
    await recipient.checkVisibility(
      recipient.getProfileRow(data.profileName),
      expected.recipientRoot,
    );
    await recipient.checkContains(
      (recipientRoot.profiles ?? []).map((profile) => profile.name),
      data.profileName,
      'профиль в списке корня Cal ID получателя',
      expectedResult,
    );
  }
}

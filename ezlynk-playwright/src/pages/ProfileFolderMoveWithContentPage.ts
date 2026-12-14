import { test, type Locator, type Response } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_WITH_CONTENT as data } from '../testdata/profileFolderMoveWithContent.js';
import { ProfileFolderMoveToRootPage } from './ProfileFolderMoveToRootPage.js';

type FolderMoveWithContentFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveWithContentFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Перемещение папки с вложенной папкой и профилями через окно "MOVE 1 ITEM TO" (кейс AA-900549-001). */
export class ProfileFolderMoveWithContentPage extends ProfileFolderMoveToRootPage {
  /** Папка "Folder with content" создана тестом (для Cleanup). */
  private sourceCreated = false;
  /** Папка "Target folder" создана тестом (для Cleanup). */
  private targetCreated = false;
  /** Нажата кнопка "Move": "Folder with content" может лежать в "Target folder" (для Cleanup). */
  private folderMoved = false;
  /** Draft-копии, ещё не опубликованные в свои папки (для Cleanup). */
  private readonly unpublishedDrafts = new Set<number>();

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит папку в дереве визарда "Publish" по имени.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getPublishTreeItem(name: string): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep
      .locator('app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Запускает ожидание HTTP-ответа с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param path Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    path: string,
    predicate: (response: Response) => boolean,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout: data.slowRequestTimeoutMs });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Открывает вкладку INFO профиля и меню 3dot его панели действий.
   * @param folder Вкладка Cal ID профиля: public или draft.
   * @param id Id профиля.
   */
  async openProfileInfoMenu(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileInfo(folder, id));
    await this.waitFor(this.infoMenuButton);
    // Кнопка 3dot игнорирует клик, пока страница профиля догружает данные.
    await test.step(`Дождаться загрузки страницы профиля [состояние=${'networkidle'}]`, () =>
      this.page.waitForLoadState('networkidle', { timeout: data.slowRequestTimeoutMs }));
    await this.click(this.infoMenuButton);
  }

  /**
   * Копирует общий профиль "AAT-REAL pub 5" без открытия редактора; копия попадает в DRAFT.
   * @param name Имя копии с меткой прогона.
   * @returns Id draft-копии.
   */
  async createProfileCopy(name: string): Promise<number> {
    const copyNamed = this.startSlowResponseWait(
      data.api.copyName,
      (response) => new URL(response.url()).pathname === data.api.copyName,
    );
    await this.openProfileInfoMenu('public', data.sourceProfileId);
    await this.click(this.getMenuItem(data.copyOption));
    // Стенд подставляет имя копии по ответу CopyName; ввод до ответа перезаписывается.
    await copyNamed();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.unpublishedDrafts.add(id);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Публикует draft-копию в свою папку: 3dot → "Publish" → папка в дереве → "Next" → "Publish".
   * @param id Id draft-копии.
   * @param folderPath Путь до папки публикации от корня Cal ID (родители раскрываются в дереве).
   * @param folderId Id папки публикации.
   */
  async publishToFolder(id: number, folderPath: string[], folderId: number): Promise<void> {
    await this.openProfileInfoMenu('draft', id);
    await this.click(this.getMenuItem(data.publishOption));
    for (const parent of folderPath.slice(0, -1))
      await this.click(this.getPublishTreeItem(parent).locator('.item-state .icon-dropdown-icon'));
    const folder = this.getPublishTreeItem(folderPath.at(-1) ?? '');
    await this.click(folder.locator('.item-name'));
    await this.waitFor(this.getTreeTick(folder));
    await this.click(this.getPublishButton('Next'));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const publishPath = data.api.buildPublish(id);
    const published = this.startSlowResponseWait(
      publishPath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === publishPath,
    );
    await this.click(this.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии принята стендом');
    this.unpublishedDrafts.delete(id);
    await this.checkEqual(
      new URL(response.url()).searchParams.get('folderId'),
      String(folderId),
      'папка публикации',
    );
    await this.waitFor(this.publishStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID свои "Folder with content" (с "Nested folder" и
   * профилем "pub 3") и "Target folder", в "Nested folder" — профиль "pub 4"; стартовая страница — корень Cal ID.
   */
  async prepareFolderWithContent(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.sourceFolderName);
    this.sourceCreated = true;
    await this.createRootFolder(data.targetFolderName);
    this.targetCreated = true;
    await this.scrollToFolderRow(data.sourceFolderName);
    const sourceId = await this.openFolderByName(data.sourceFolderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.nestedFolderName);
    const { folders = [] }: FolderListBody = await this.submitFolder(sourceId);
    await this.waitFor(this.modal, 'detached');
    const nested = folders.find((folder) => folder.name === data.nestedFolderName);
    if (!nested) throw new Error(`В папке ${data.sourceFolderName} нет ${data.nestedFolderName}`);

    const pub3Id = await this.createProfileCopy(data.pub3ProfileName);
    await this.publishToFolder(pub3Id, [data.sourceFolderName], sourceId);
    const pub4Id = await this.createProfileCopy(data.pub4ProfileName);
    await this.publishToFolder(pub4Id, [data.sourceFolderName, data.nestedFolderName], nested.id);

    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.sourceFolderName);
  }

  /**
   * Удаляет draft-копию через 3dot вкладки INFO → "Delete" → "Delete".
   * @param id Id draft-копии.
   */
  async deleteDraftProfile(id: number): Promise<void> {
    await this.openProfileInfoMenu('draft', id);
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title .title'),
      data.deleteProfileTitle,
    );
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
    await this.checkEqual((await deleted()).ok(), true, 'удаление draft-копии принято стендом');
    this.unpublishedDrafts.delete(id);
  }

  /**
   * Выполняет Cleanup: удаляет свои папки из корня Cal ID (вместе с содержимым) и неопубликованные копии.
   */
  async deleteCaseData(): Promise<void> {
    const names = [
      ...(this.targetCreated ? [data.targetFolderName] : []),
      ...(this.sourceCreated && !this.folderMoved ? [data.sourceFolderName] : []),
    ];
    for (const name of names) {
      await this.openCalIdRoot();
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
    for (const id of [...this.unpublishedDrafts]) await this.deleteDraftProfile(id);
  }

  /**
   * Сценарий AA-900549-001: "Folder with content" с вложенной папкой и профилями переносится в "Target folder".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveWithContent({
    folderPage: page,
    expectedResult,
  }: FolderMoveWithContentFixtures): Promise<void> {
    const { expected } = data;
    const sourceRow = page.getFolderRow(data.sourceFolderName);
    const targetItem = page.getTreeItem(data.targetFolderName);

    // Шаг 1: 3dot в строке "Folder with content".
    await page.hover(sourceRow);
    await page.click(page.getFolderMenuButton(data.sourceFolderName));
    await page.checkVisibility(page.getMenuItem(data.moveOption), expected.menu);

    // Шаг 2: опция "Move".
    await page.click(page.getMenuItem(data.moveOption));
    await page.checkText(page.moveModalTitle, data.moveModalTitle, expected.modal);
    await page.checkVisibility([page.rootTreeItem, targetItem], expected.modal);

    // Шаг 3: папка "Target folder" в окне.
    await page.click(targetItem.locator('.item-name').first());
    await page.checkClass(targetItem, /\bselected\b/, expected.targetSelected);
    await page.checkVisibility(page.getTreeTick(targetItem), expected.targetSelected);

    // Шаг 4: кнопка "Move" окна.
    page.folderMoved = true;
    await page.submitMove();
    await page.checkElementCount(page.moveModal, 0, expected.closed);
    await page.checkElementCount(sourceRow, 0, expected.goneFromRoot);

    // Шаг 5: открыть папку "Target folder".
    await page.scrollToFolderRow(data.targetFolderName);
    await page.openFolderByName(data.targetFolderName);
    await page.checkText(page.currentFolderCrumb, data.targetFolderName, expected.inTarget);
    await page.checkVisibility(sourceRow, expected.inTarget);

    // Шаг 6: открыть папку "Folder with content".
    await page.openFolderByName(data.sourceFolderName);
    await page.checkText(page.currentFolderCrumb, data.sourceFolderName, expected.sourceContent);
    await page.checkVisibility(
      [page.getFolderRow(data.nestedFolderName), page.getProfileRow(data.pub3ProfileName)],
      expected.sourceContent,
    );

    // Шаг 7: открыть вложенную папку "Nested folder".
    await page.openFolderByName(data.nestedFolderName);
    await page.checkText(page.currentFolderCrumb, data.nestedFolderName, expected.nestedContent);
    await page.checkVisibility(page.getProfileRow(data.pub4ProfileName), expectedResult);
  }
}

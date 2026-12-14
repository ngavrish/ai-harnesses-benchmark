import { test, type Page } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_WITH_CONTENT as copyData } from '../testdata/profileFolderMoveWithContent.js';
import { PROFILE_FOLDER_RENAME as renameData } from '../testdata/profileFolderRename.js';
import { PROFILE_FOLDER_RENAME_PROFILE_NAME as data } from '../testdata/profileFolderRenameProfileName.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.js';
import { ProfileFolderRenamePage } from './ProfileFolderRenamePage.js';

type FolderRenameProfileNameFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderRenameProfileNameFixtures.js').test>[2]
>[0];

type RootProfileList = { profiles?: Array<{ id: number; name: string }> };

/** Корень Cal ID на вкладке PUBLIC: "Rename" папки в имя профиля той же папки (кейс AA-900556-001). */
export class ProfileFolderRenameProfileNamePage extends ProfileFolderRenamePage {
  /** Копирование, публикация и удаление профиля с вкладки INFO (общие шаги AA-900549). */
  readonly profiles: ProfileFolderMoveWithContentPage;
  /** Нажата кнопка "Publish": в корне Cal ID может быть свой профиль (для Cleanup). */
  private publishAttempted = false;
  /** Id draft-копии, ещё не опубликованной в корень Cal ID (для Cleanup). */
  private draftId: number | undefined;

  /**
   * Создаёт страницу кейса.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
    this.profiles = new ProfileFolderMoveWithContentPage(page);
  }

  /**
   * Публикует draft-копию в корень Cal ID: 3dot вкладки INFO → "Publish" → корень → "Next" → "Publish".
   * @param id Id draft-копии.
   */
  async publishToCalIdRoot(id: number): Promise<void> {
    const { profiles } = this;
    await profiles.openProfileInfoMenu('draft', id);
    await this.click(this.getMenuItem(copyData.publishOption));
    const root = profiles.getPublishTreeItem(data.calId).first();
    await this.waitFor(root);
    if (!(await profiles.getTreeTick(root).count())) await this.click(root.locator('.item-name'));
    await this.waitFor(profiles.getTreeTick(root));
    await this.click(profiles.getPublishButton('Next'));
    await this.checkText(
      profiles.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const publishPath = copyData.api.buildPublish(id);
    const published = profiles.startSlowResponseWait(
      publishPath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === publishPath,
    );
    this.publishAttempted = true;
    await this.click(profiles.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии в корень Cal ID принята стендом');
    // Опубликованная копия получает новый id, draft-копии больше нет.
    this.draftId = undefined;
    await this.waitFor(profiles.publishStep, 'detached');
  }

  /**
   * Читает из списка корня Cal ID (PUBLIC) id своих профилей кейса текущего прогона.
   * @returns Id профилей с префиксом кейса и меткой прогона.
   */
  async readOwnProfileIds(): Promise<number[]> {
    const path = data.api.publicList;
    const body = await test.step(`Прочитать ответ API [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`);
        return (await response.json()) as RootProfileList;
      }, path));
    return (body.profiles ?? [])
      .filter((profile) => profile.name.startsWith(data.namePrefix) && isRunName(profile.name))
      .map((profile) => profile.id);
  }

  /**
   * Удаляет свои опубликованные профили кейса из корня Cal ID через 3dot вкладки INFO → "Delete" → "Delete".
   */
  async deletePublishedProfiles(): Promise<void> {
    if (!this.publishAttempted) return;
    for (const id of await this.readOwnProfileIds()) await this.deletePublicProfile(id);
  }

  /**
   * Удаляет публичный профиль через 3dot вкладки INFO → "Delete" → "Delete" и ждёт ухода со страницы профиля.
   * @param id Id профиля.
   */
  async deletePublicProfile(id: number): Promise<void> {
    const { profiles } = this;
    await profiles.openProfileInfoMenu('public', id);
    await this.click(this.getMenuItem(data.deleteOption));
    const deleteModal = this.page.locator('app-delete-ecu-item-modal');
    await this.checkText(deleteModal.locator('app-modal-title .title'), data.deleteProfileTitle);
    const deleted = profiles.startSlowResponseWait(
      copyData.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === copyData.api.deleteItems,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
    await this.checkEqual((await deleted()).ok(), true, 'удаление своего профиля принято стендом');
    // После удаления стенд уводит со страницы профиля; следующий переход до этого прерывается.
    await test.step(`Дождаться ухода со страницы профиля [id=${id}]`, () =>
      this.page.waitForURL((url) => !url.pathname.includes(`/profile/${id}/`), {
        timeout: copyData.slowRequestTimeoutMs,
      }));
  }

  /**
   * Удаляет из корня Cal ID свои папки кейса (под старым и новым именем) через 3dot → "Delete".
   */
  async deleteOwnFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
    const own = folders.filter(
      (folder) =>
        folder.parentId === null &&
        folder.name.startsWith(data.namePrefix) &&
        isRunName(folder.name),
    );
    for (const folder of own) {
      await this.scrollToFolderRow(folder.name);
      await this.deleteFolder(folder.name);
    }
  }

  /**
   * Выполняет Cleanup: удаляет свои папки, свой опубликованный профиль и неопубликованную копию.
   */
  async deleteCaseData(): Promise<void> {
    await this.deleteOwnFolders();
    await this.deletePublishedProfiles();
    if (this.draftId !== undefined) await this.profiles.deleteDraftProfile(this.draftId);
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID своя папка "AA-900556 old" и свой профиль
   * "AA-900556 pub 5" (копия "AAT-REAL pub 5", опубликованная в корень); стартовая страница — корень Cal ID.
   */
  async prepareFolderAndProfile(): Promise<void> {
    await this.logIn();
    await this.deleteOwnFolders();
    await this.createRootFolder(data.oldFolderName);
    this.draftId = await this.profiles.createProfileCopy(data.profileName);
    await this.publishToCalIdRoot(this.draftId);
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.oldFolderName);
  }

  /**
   * Сценарий AA-900556-001: 3dot у "AA-900556 old" → "Rename" → имя профиля "AA-900556 pub 5" → "Save".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderRenameToProfileName({
    folderPage: page,
    expectedResult,
  }: FolderRenameProfileNameFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot в строке папки "AA-900556 old".
    await page.hover(page.getFolderRow(data.oldFolderName));
    await page.click(page.getFolderMenuButton(data.oldFolderName));
    await page.checkVisibility(page.getMenuItem(renameData.renameOption), expected.menu);

    // Шаг 2: опция "Rename".
    await page.click(page.getMenuItem(renameData.renameOption));
    await page.checkText(page.renameModalTitle, renameData.renameModalTitle, expected.modal);

    // Шаг 3: имя существующего профиля "AA-900556 pub 5".
    await page.fill(page.renameInput, data.profileName);
    await page.checkValue(page.renameInput, data.profileName, expected.input);

    // Шаг 4: "Save".
    const renamed = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        renameData.api.rename.test(new URL(response.url()).pathname),
    );
    await page.click(page.getRenameButton(renameData.saveButtonText));
    const response = await renamed;
    await page.checkEqual(response.ok(), true, 'переименование принято стендом', expected.renamed);
    await page.checkElementCount(page.renameModal, 0, expected.renamed);
    await page.checkElementCount(page.getFolderRow(data.oldFolderName), 0, expected.renamed);
    await page.checkElementCount(page.getFolderRow(data.profileName), 1, expected.renamed);
    await page.checkVisibility(page.getFolderRow(data.profileName), expectedResult);
  }
}

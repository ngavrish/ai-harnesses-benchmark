import { test, type Page } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_WITH_CONTENT as copyData } from '../testdata/profileFolderMoveWithContent.w6.js';
import { PROFILE_FOLDER_RENAME as renameData } from '../testdata/profileFolderRename.w6.js';
import { PROFILE_FOLDER_RENAME_PROFILE_NAME as data } from '../testdata/profileFolderRenameProfileName.w6.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.w6.js';
import { ProfileFolderRenamePage } from './ProfileFolderRenamePage.w6.js';

type FolderRenameProfileNameFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderRenameProfileNameFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: "Rename" папки в имя профиля той же папки (кейс AA-900556-001) только
 * через UI. Своя папка ищется прокруткой таблицы с догрузкой порций, её id читается из test-id строки
 * при создании; id своей копии профиля — из ответа стенда на "Create" окна Copy. Cleanup удаляет по id
 * только папку и профиль этого прогона.
 */
export class ProfileFolderRenameProfileNamePage extends ProfileFolderRenamePage {
  /** Копирование и публикация профиля с вкладки INFO (общие шаги AA-900549). */
  readonly profiles: ProfileFolderMoveWithContentPage;
  /** Id своей копии "AAT-REAL pub 5" (draft или уже опубликованной в корень Cal ID) для Cleanup. */
  private ownProfileId: number | undefined;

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
    await this.click(profiles.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии в корень Cal ID принята стендом');
    await this.waitFor(profiles.publishStep, 'detached');
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT (публикация могла не дойти до конца); если его нет ни там, ни там, ничего не делает.
   * @param id Id профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const { profiles } = this;
    for (const folder of ['public', 'draft'] as const) {
      const path = copyData.routes.buildProfileInfo(folder, id);
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        this.page.goto(new URL(path, this.page.url()).href, {
          timeout: copyData.slowRequestTimeoutMs,
        }));
      const isFound = await Promise.race([
        profiles.infoMenuButton
          .first()
          .waitFor({ timeout: copyData.slowRequestTimeoutMs })
          .then(() => true),
        this.page
          .waitForURL(/\/wp\/notFound/, { timeout: copyData.slowRequestTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      // Кнопка 3dot игнорирует клик, пока страница профиля догружает данные.
      await test.step(`Дождаться загрузки страницы профиля [состояние=${'networkidle'}]`, () =>
        this.page.waitForLoadState('networkidle', { timeout: copyData.slowRequestTimeoutMs }));
      await this.click(profiles.infoMenuButton);
      await this.click(this.getMenuItem(data.deleteOption));
      const deleteModal = this.page.locator('app-delete-ecu-item-modal');
      await this.checkText(deleteModal.locator('app-modal-title .title'), data.deleteProfileTitle);
      const deleted = profiles.startSlowResponseWait(
        copyData.api.deleteItems,
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === copyData.api.deleteItems,
      );
      await this.click(profiles.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
      await this.checkEqual(
        (await deleted()).ok(),
        true,
        'удаление своего профиля принято стендом',
      );
      // После удаления стенд уводит со страницы профиля; следующий переход до этого прерывается.
      await test.step(`Дождаться ухода со страницы профиля [id=${id}]`, () =>
        this.page.waitForURL((url) => !url.pathname.includes(`/profile/${id}/`), {
          timeout: copyData.slowRequestTimeoutMs,
        }));
      return;
    }
  }

  /**
   * Выполняет Cleanup: удаляет по id свою папку (под любым именем) и свою копию профиля.
   */
  async deleteCaseData(): Promise<void> {
    if (this.page.isClosed()) return;
    await this.deleteOwnFolders();
    if (this.ownProfileId === undefined) return;
    await this.deleteOwnProfileById(this.ownProfileId);
    this.ownProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID своя папка "AA-900556 old" и свой профиль
   * "AA-900556 pub 5" (копия "AAT-REAL pub 5", опубликованная в корень); стартовая страница — корень Cal ID
   * с видимой строкой папки. Имена содержат метку прогона, поэтому таких данных на стенде ещё нет.
   */
  async prepareFolderAndProfile(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.oldFolderName);
    this.ownProfileId = await this.profiles.createProfileCopy(data.profileName);
    await this.publishToCalIdRoot(this.ownProfileId);
    // Опубликованная копия сохраняет id: Cleanup найдёт её по нему на вкладке PUBLIC.
    const publicInfo = copyData.routes.buildProfileInfo('public', this.ownProfileId);
    await this.openRoute(publicInfo);
    await this.waitFor(this.profiles.infoMenuButton);
    await this.checkUrl(this.page, new RegExp(`${publicInfo}$`));
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.oldFolderName);
    await row.scrollIntoViewIfNeeded();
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

    // Шаг 4: "Save"; запрос переименования отправляет само приложение.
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

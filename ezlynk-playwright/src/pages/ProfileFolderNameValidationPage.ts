import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_CREATION as folders } from '../testdata/profileFolderCreation.js';
import { PROFILE_FOLDER_NAME_VALIDATION as data } from '../testdata/profileFolderNameValidation.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type FolderNameValidationFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderNameValidationFixtures.js').test>[2]
>[0];

/** Окно "Create folder" в корне Cal ID: ошибки пустого и занятого имени папки. */
export class ProfileFolderNameValidationPage extends ProfileFolderCreationPage {
  /** Момент последнего нажатия "Create" (performance.now() страницы). */
  private createClickedAt?: number;

  /**
   * Находит круглую иконку ошибки (!) в поле "Folder name".
   * @returns Локатор иконки ошибки поля.
   */
  get folderNameErrorIcon(): Locator {
    return this.modal.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит тултип ошибки поля "Folder name".
   * @returns Локатор содержимого тултипа.
   */
  get folderNameErrorTip(): Locator {
    return this.modal.locator('app-field-error-handler app-tip-content');
  }

  /**
   * Находит кнопку "Create" окна "Create folder".
   * @returns Локатор кнопки создания.
   */
  get createButton(): Locator {
    return this.getFooterButton('Create');
  }

  /**
   * Нажимает "Create", выдержав паузу app-button после предыдущего нажатия этой кнопки.
   */
  async clickCreate(): Promise<void> {
    const since = this.createClickedAt;
    if (since !== undefined) {
      await test.step(`Дождаться готовности кнопки Create [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        }));
    }
    await this.click(this.createButton);
    this.createClickedAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает "Create" с занятым именем и дожидается ответа на запрос создания папки.
   */
  async submitDuplicateName(): Promise<void> {
    const answered = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === folders.api.createFolder,
    );
    await this.clickCreate();
    await answered;
  }

  /**
   * Закрывает окно "Create folder" крестиком, если оно открыто (Cleanup, без создания папки).
   */
  async closeModalIfOpen(): Promise<void> {
    if ((await this.modal.count()) === 0) return;
    await this.click(this.page.locator('app-modal-close-button'));
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Удаляет из корня Cal ID папку "AA-900466 existing" этого прогона через 3dot → "Delete", догрузив список прокруткой.
   */
  async deleteExistingFolders(): Promise<void> {
    await this.openCalIdRoot();
    const row = this.getFolderRow(data.existingFolderName);
    await this.scrollToListRow(row);
    if ((await row.count()) > 0) await this.deleteFolder(data.existingFolderName);
  }

  /**
   * Выполняет Preconditions: вход техником A и подпапка "AA-900466 existing" в корне Cal ID через "+ New".
   */
  async prepareExistingFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.existingFolderName);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(data.existingFolderName));
  }

  /**
   * Выполняет Cleanup: закрывает окно без создания папки и удаляет папку "AA-900466 existing".
   */
  async cleanUpExistingFolder(): Promise<void> {
    await this.closeModalIfOpen();
    await this.deleteExistingFolders();
  }

  /**
   * Сценарий AA-900466-001: "Create" с пустым и с занятым в корне Cal ID именем папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderNameValidation({
    folderPage: page,
    expectedResult,
  }: FolderNameValidationFixtures): Promise<void> {
    // Шаг 1: "+ New".
    await page.click(page.newButton);
    await page.checkVisibility(page.createFolderOption, data.expected.dropdown);

    // Шаг 2: "Create folder".
    await page.click(page.createFolderOption);
    await page.checkVisibility(
      [page.createFolderTitle, page.folderNameInput, page.createButton],
      data.expected.modal,
    );

    // Шаг 3: "Create" с пустым "Folder name".
    await page.clickCreate();
    await page.checkVisibility(page.folderNameErrorIcon, data.expected.emptyIcon);

    // Шаг 4: иконка (!).
    await page.click(page.folderNameErrorIcon);
    await page.checkVisibility(page.folderNameErrorTip, data.expected.emptyTip);
    await page.checkText(page.folderNameErrorTip, data.emptyNameTip, data.expected.emptyTip);

    // Шаги 5–6: имя "AA-900466 existing" и "Create".
    await page.fill(page.folderNameInput, data.existingFolderName);
    await page.submitDuplicateName();
    await page.checkVisibility(page.folderNameErrorIcon, data.expected.duplicateIcon);
    await page.checkElementCount(
      page.getFolderRow(data.existingFolderName),
      1,
      data.expected.noDuplicate,
    );

    // Шаг 7: иконка (!).
    await page.click(page.folderNameErrorIcon);
    await page.checkVisibility(page.folderNameErrorTip, data.expected.duplicateTip);
    await page.checkText(page.folderNameErrorTip, data.duplicateNameTip, expectedResult);
  }
}

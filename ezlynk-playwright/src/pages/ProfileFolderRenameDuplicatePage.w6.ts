import { type Locator } from '@playwright/test';
import { PROFILE_FOLDER_RENAME as renameData } from '../testdata/profileFolderRename.w6.js';
import { PROFILE_FOLDER_RENAME_DUPLICATE as data } from '../testdata/profileFolderRenameDuplicate.w6.js';
import { ProfileFolderRenamePage } from './ProfileFolderRenamePage.w6.js';

type FolderRenameDuplicateFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderRenameDuplicateFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: "Rename" папки в имя соседней папки (кейс AA-900554-001) только через UI.
 * Свои папки ищутся прокруткой таблицы с догрузкой порций, их id читаются из test-id строк при создании,
 * Cleanup удаляет по id только папки этого прогона.
 */
export class ProfileFolderRenameDuplicatePage extends ProfileFolderRenamePage {
  /**
   * Находит круглую иконку (!) ошибки поля имени окна "RENAME FOLDER".
   * @returns Локатор иконки.
   */
  get renameErrorIcon(): Locator {
    return this.renameModal.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит тултип ошибки поля имени окна "RENAME FOLDER".
   * @returns Локатор контейнера тултипа.
   */
  get renameErrorTip(): Locator {
    return this.renameModal.locator('app-field-error-handler app-tip-content');
  }

  /**
   * Выполняет Preconditions: вход техником A, папки "AA-900554 old" и "AA-900554 existing" этого прогона
   * в корне Cal ID; корень открывается заново, строка "AA-900554 old" находится прокруткой таблицы.
   * Имена папок содержат метку прогона, поэтому папок кейса с такими именами на стенде ещё нет.
   */
  async prepareDuplicateFolders(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.oldFolderName);
    await this.createRootFolder(data.existingFolderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.oldFolderName);
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Сценарий AA-900554-001: 3dot у "AA-900554 old" → "Rename" → "AA-900554 existing" → "Save".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderRenameDuplicate({
    folderPage: page,
    expectedResult,
  }: FolderRenameDuplicateFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot в строке папки "AA-900554 old".
    await page.hover(page.getFolderRow(data.oldFolderName));
    await page.click(page.getFolderMenuButton(data.oldFolderName));
    await page.checkVisibility(page.getMenuItem(renameData.renameOption), data.expected.menu);

    // Шаг 2: опция "Rename".
    await page.click(page.getMenuItem(renameData.renameOption));
    await page.checkText(page.renameModalTitle, renameData.renameModalTitle, data.expected.modal);
    await page.checkVisibility(page.renameInput, data.expected.modal);

    // Шаг 3: имя существующей папки "AA-900554 existing".
    await page.fill(page.renameInput, data.existingFolderName);
    await page.checkValue(page.renameInput, data.existingFolderName, data.expected.input);

    // Шаг 4: "Save" — стенд отклоняет переименование и показывает (!) у поля имени.
    const renamed = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        renameData.api.rename.test(new URL(response.url()).pathname),
    );
    await page.click(page.getRenameButton(renameData.saveButtonText));
    const response = await renamed;
    await page.checkEqual(response.ok(), false, data.expected.error);
    await page.checkVisibility(page.renameModal, data.expected.error);
    await page.checkValue(page.renameInput, data.existingFolderName, data.expected.error);
    await page.checkVisibility(page.renameErrorIcon, data.expected.error);
    await page.checkElementCount(page.getFolderRow(data.oldFolderName), 1, data.expected.error);
    await page.checkElementCount(
      page.getFolderRow(data.existingFolderName),
      1,
      data.expected.error,
    );
    await page.click(page.renameErrorIcon);
    await page.checkClass(page.renameErrorTip, data.tipShownClass, data.expected.error);
    await page.checkVisibility(page.renameErrorTip, data.expected.error);
    await page.checkText(page.renameErrorTip, data.duplicateNameError, expectedResult);
  }
}

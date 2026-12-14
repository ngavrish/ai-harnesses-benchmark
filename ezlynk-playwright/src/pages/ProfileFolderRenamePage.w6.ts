import { type Locator } from '@playwright/test';
import { PROFILE_FOLDER_RENAME as data } from '../testdata/profileFolderRename.w6.js';
import { ProfileFolderMoveModalPage } from './ProfileFolderMoveModalPage.w6.js';

type FolderRenameFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderRenameFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: 3dot папки → "Rename" → окно "RENAME FOLDER" (кейс AA-900553-001)
 * только через UI. Своя папка ищется прокруткой таблицы с догрузкой порций, её id читается из test-id
 * строки при создании, Cleanup удаляет по id только папку этого прогона (под любым именем).
 */
export class ProfileFolderRenamePage extends ProfileFolderMoveModalPage {
  /**
   * Находит окно переименования папки.
   * @returns Локатор окна "RENAME FOLDER".
   */
  get renameModal(): Locator {
    return this.modal.filter({
      has: this.page.locator('app-modal-title').filter({ hasText: data.renameModalTitle }),
    });
  }

  /**
   * Находит заголовок окна переименования.
   * @returns Локатор заголовка.
   */
  get renameModalTitle(): Locator {
    return this.renameModal.locator('app-modal-title');
  }

  /**
   * Находит поле имени окна переименования.
   * @returns Локатор поля имени.
   */
  get renameInput(): Locator {
    return this.renameModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку подвала окна переименования по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getRenameButton(text: RegExp): Locator {
    return this.renameModal.locator('app-modal-footer app-button').filter({ hasText: text });
  }

  /**
   * Выполняет Preconditions: вход техником A, папка "AA-900553 old" этого прогона в корне Cal ID;
   * корень открывается заново, строка папки находится прокруткой таблицы с догрузкой порций.
   * Имя папки содержит метку прогона, поэтому папки кейса с таким именем на стенде ещё нет.
   */
  async prepareRenameFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.oldFolderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.oldFolderName);
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Выполняет Cleanup: закрывает окно "RENAME FOLDER" кнопкой "Cancel", если оно осталось открытым.
   */
  async closeRenameModalIfOpen(): Promise<void> {
    if (this.page.isClosed() || !(await this.renameModal.count())) return;
    await this.click(this.getRenameButton(data.cancelButtonText));
    await this.waitFor(this.renameModal, 'detached');
  }

  /**
   * Сценарий AA-900553-001: 3dot у "AA-900553 old" → "Rename" → "AA-900553 new" → "Save".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderRename({
    folderPage: page,
    expectedResult,
  }: FolderRenameFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot в строке папки "AA-900553 old".
    await page.hover(page.getFolderRow(data.oldFolderName));
    await page.click(page.getFolderMenuButton(data.oldFolderName));
    await page.checkVisibility(page.getMenuItem(data.renameOption), data.expected.menu);

    // Шаг 2: опция "Rename".
    await page.click(page.getMenuItem(data.renameOption));
    await page.checkText(page.renameModalTitle, data.renameModalTitle, data.expected.modal);
    await page.checkVisibility(page.renameInput, data.expected.modal);

    // Шаг 3: имя "AA-900553 new".
    await page.fill(page.renameInput, data.newFolderName);
    await page.checkValue(page.renameInput, data.newFolderName, data.expected.input);

    // Шаг 4: "Save"; запрос переименования отправляет само приложение.
    const renamed = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        data.api.rename.test(new URL(response.url()).pathname) &&
        response.ok(),
    );
    await page.click(page.getRenameButton(data.saveButtonText));
    await renamed;
    await page.checkElementCount(page.renameModal, 0, data.expected.renamed);
    await page.checkElementCount(page.getFolderRow(data.oldFolderName), 0, data.expected.renamed);
    await page.checkVisibility(page.getFolderRow(data.newFolderName), expectedResult);
  }
}

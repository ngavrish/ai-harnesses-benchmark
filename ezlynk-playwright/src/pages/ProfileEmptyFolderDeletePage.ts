import { type Locator } from '@playwright/test';
import { PROFILE_EMPTY_FOLDER_DELETE as data } from '../testdata/profileEmptyFolderDelete.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.js';

type EmptyFolderDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileEmptyFolderDeleteFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: удаление пустой папки через 3dot → "Delete" (кейс AA-900558-001). */
export class ProfileEmptyFolderDeletePage extends ProfileFolderDeleteWarningPage {
  /**
   * Находит всплывающие уведомления об ошибке.
   * @returns Локатор уведомлений с текстом ошибки.
   */
  get errorNotifications(): Locator {
    return this.page
      .locator('app-notification-info')
      .filter({ hasText: data.errorNotificationText });
  }

  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона через 3dot → "Delete" (подготовка и Cleanup).
   */
  async deleteEmptyFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
    const own = folders.filter(
      (folder) =>
        folder.parentId === null &&
        folder.name.startsWith(data.folderPrefix) &&
        isRunName(folder.name),
    );
    for (const folder of own) {
      await this.scrollToFolderRow(folder.name);
      await this.deleteFolder(folder.name);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, пустая папка "AA-900558" в корне Cal ID на вкладке PUBLIC.
   */
  async prepareEmptyFolder(): Promise<void> {
    await this.logIn();
    await this.deleteEmptyFolders();
    await this.createRootFolder(data.folderName);
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.folderName);
  }

  /**
   * Сценарий AA-900558-001: 3dot у "AA-900558" → "Delete" → предупреждение → "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyFolderDelete({
    folderPage: page,
    expectedResult,
  }: EmptyFolderDeleteFixtures): Promise<void> {
    const folderRow = page.getFolderRow(data.folderName);

    // Шаг 1: кнопка 3dot в строке папки "AA-900558".
    await page.hover(folderRow);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), data.expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    await page.checkTextContains(page.warningBody, data.warningConfirmText, data.expected.warning);
    await page.checkVisibility(page.getWarningButton(data.deleteButtonText), data.expected.warning);

    // Шаг 3: кнопка "Delete" в окне-предупреждении.
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await page.click(page.getWarningButton(data.deleteButtonText));
    const response = await deleted;
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', data.expected.closed);
    await page.checkElementCount(page.warningModal, 0, data.expected.closed);
    await page.checkElementCount(page.errorNotifications, 0, data.expected.closed);
    await page.checkElementCount(folderRow, 0, expectedResult);
  }
}

import { type Locator } from '@playwright/test';
import { PROFILE_EMPTY_FOLDER_DELETE as data } from '../testdata/profileEmptyFolderDelete.w6.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.w6.js';

type EmptyFolderDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileEmptyFolderDeleteFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: удаление пустой папки через 3dot → "Delete" (кейс AA-900558-001)
 * только через UI. Своя папка ищется прокруткой таблицы с догрузкой порций, её id читается из test-id
 * строки при создании; Cleanup удаляет по id только папку этого прогона, если сценарий её не удалил.
 */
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
   * Выполняет Preconditions: вход техником A, пустая папка "AA-900558" этого прогона в корне Cal ID на
   * вкладке PUBLIC; корень открывается заново, строка папки находится прокруткой таблицы с догрузкой порций.
   * Имя папки содержит метку прогона, поэтому папки кейса с таким именем на стенде ещё нет.
   */
  async prepareEmptyFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.folderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.folderName);
    await row.scrollIntoViewIfNeeded();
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
    const folderId = await page.readFolderId(folderRow.first());

    // Шаг 1: кнопка 3dot в строке папки "AA-900558".
    await page.hover(folderRow);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), data.expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    await page.checkTextContains(page.warningBody, data.warningConfirmText, data.expected.warning);
    await page.checkVisibility(page.getWarningButton(data.deleteButtonText), data.expected.warning);

    // Шаг 3: кнопка "Delete" в окне-предупреждении; запрос удаления отправляет само приложение.
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await page.click(page.getWarningButton(data.deleteButtonText));
    const response = await deleted;
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', data.expected.closed);
    page.removeOwnFolderId(folderId);
    await page.checkElementCount(page.warningModal, 0, data.expected.closed);
    await page.checkElementCount(page.errorNotifications, 0, data.expected.closed);
    await page.checkElementCount(page.getFolderRowById(folderId), 0, data.expected.deleted);
    await page.checkElementCount(folderRow, 0, expectedResult);
  }
}

import { type Locator } from '@playwright/test';
import { PROFILE_FOLDER_DELETE_WARNING as data } from '../testdata/profileFolderDeleteWarning.w6.js';
import { ProfileFolderMoveModalPage } from './ProfileFolderMoveModalPage.w6.js';

type FolderDeleteWarningFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderDeleteWarningFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: 3dot папки → "Delete" → окно-предупреждение (кейс AA-900557-001)
 * только через UI. Своя папка ищется прокруткой таблицы с догрузкой порций, её id читается из test-id
 * строки при создании; Cleanup удаляет по id только папку этого прогона, если сценарий её не удалил.
 */
export class ProfileFolderDeleteWarningPage extends ProfileFolderMoveModalPage {
  /**
   * Находит окно-предупреждение об удалении.
   * @returns Локатор окна "DELETE 1 item".
   */
  get warningModal(): Locator {
    return this.modal.filter({
      has: this.page.locator('app-modal-title').filter({ hasText: data.warningTitle }),
    });
  }

  /**
   * Находит заголовок окна-предупреждения.
   * @returns Локатор заголовка.
   */
  get warningTitle(): Locator {
    return this.warningModal.locator('app-modal-title');
  }

  /**
   * Находит тело окна-предупреждения.
   * @returns Локатор тела окна.
   */
  get warningBody(): Locator {
    return this.warningModal.locator('app-modal-body');
  }

  /**
   * Находит выделенную строку предупреждения "This cannot be undone.".
   * @returns Локатор строки предупреждения.
   */
  get warningCritical(): Locator {
    return this.warningBody.locator('.header-critical');
  }

  /**
   * Находит кнопку подвала окна-предупреждения по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWarningButton(text: string): Locator {
    return this.warningModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Выполняет Preconditions: вход техником A, папка "AA-900557" этого прогона в корне Cal ID на вкладке
   * PUBLIC; корень открывается заново, строка папки находится прокруткой таблицы с догрузкой порций.
   * Имя папки содержит метку прогона, поэтому папки кейса с таким именем на стенде ещё нет.
   */
  async prepareWarningFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.folderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.folderName);
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Выполняет Cleanup: закрывает окно-предупреждение кнопкой "Cancel", если оно осталось открытым.
   */
  async closeWarningModalIfOpen(): Promise<void> {
    if (this.page.isClosed() || !(await this.warningModal.count())) return;
    await this.click(this.getWarningButton(data.cancelButtonText));
    await this.waitFor(this.warningModal, 'detached');
  }

  /**
   * Убирает id папки из списка Cleanup после её удаления сценарием.
   * @param id Id удалённой папки.
   */
  removeOwnFolderId(id: number): void {
    const index = this.ownFolderIds.indexOf(id);
    if (index >= 0) this.ownFolderIds.splice(index, 1);
  }

  /**
   * Сценарий AA-900557-001: 3dot у "AA-900557" → "Delete" → предупреждение → "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderDeleteWarning({
    folderPage: page,
    expectedResult,
  }: FolderDeleteWarningFixtures): Promise<void> {
    const folderRow = page.getFolderRow(data.folderName);
    const folderId = await page.readFolderId(folderRow.first());

    // Шаг 1: кнопка 3dot в строке папки "AA-900557".
    await page.hover(folderRow);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), data.expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    await page.checkText(page.warningTitle, data.warningTitle, data.expected.warning);
    await page.checkTextContains(page.warningBody, data.warningConfirmText, data.expected.warning);
    await page.checkText(page.warningCritical, data.warningCriticalText, data.expected.warning);
    await page.checkVisibility(page.getWarningButton(data.deleteButtonText), data.expected.warning);
    await page.checkElementCount(folderRow, 1, data.expected.warning);

    // Шаг 3: кнопка "Delete" в окне-предупреждении; запрос удаления отправляет само приложение.
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await page.click(page.getWarningButton(data.deleteButtonText));
    await deleted;
    page.removeOwnFolderId(folderId);
    await page.checkElementCount(page.warningModal, 0, data.expected.closed);
    await page.checkElementCount(page.getFolderRowById(folderId), 0, data.expected.deleted);
    await page.checkElementCount(folderRow, 0, expectedResult);
  }
}

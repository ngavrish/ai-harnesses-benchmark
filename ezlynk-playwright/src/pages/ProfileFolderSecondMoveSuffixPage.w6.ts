import { PROFILE_FOLDER_SECOND_MOVE_SUFFIX as data } from '../testdata/profileFolderSecondMoveSuffix.w6.js';
import {
  ProfileFolderMoveNameSuffixPage,
  type SameNameFolderNames,
} from './ProfileFolderMoveNameSuffixPage.w6.js';

type FolderSecondMoveSuffixFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderSecondMoveSuffixFixtures.w6.js').test>[2]
>[0];

/**
 * Второй перенос одноимённой папки в папку назначения получает суффикс (2) (кейс AA-900551-001), только через UI:
 * свои строки ищутся прокруткой с догрузкой порций, id папок читаются из test-id строк,
 * Cleanup удаляет по id только корневые папки этого прогона (вложенные — вместе с ними).
 */
export class ProfileFolderSecondMoveSuffixPage extends ProfileFolderMoveNameSuffixPage {
  /**
   * Находит имена папок кейса AA-900551-001.
   * @returns Имена target, source 1, source 2 и вложенной папки.
   */
  protected override get folderNames(): SameNameFolderNames {
    return data;
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папки target, source 1 и source 2,
   * в каждой — "AA-900551"; "AA-900551" из source 1 перенесена в target (там "AA-900551 (1)");
   * стартовая страница — корень Cal ID с видимой строкой source 2.
   */
  async prepareSecondMoveFolders(): Promise<void> {
    await this.prepareSameNameFolders();
    await this.openFolderByName(data.sourceOneFolderName);
    await this.hover(this.getFolderRow(data.nestedFolderName));
    await this.click(this.getFolderMenuButton(data.nestedFolderName));
    await this.click(this.getMenuItem(data.moveOption));
    await this.click(this.getTreeItem(data.targetFolderName).locator('.item-name').first());
    await this.submitMove();
    await this.waitFor(this.moveModal, 'detached');
    await this.openCalIdRootTable();
    await this.scrollToFolderRow(data.sourceTwoFolderName);
  }

  /**
   * Сценарий AA-900551-001: "AA-900551" из source 2 переносится в target, где уже есть
   * "AA-900551" и "AA-900551 (1)".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSecondMoveSuffix({
    folderPage: page,
    expectedResult,
  }: FolderSecondMoveSuffixFixtures): Promise<void> {
    const { expected } = data;
    const originalId = page.getNestedFolderId(data.targetFolderName);
    const firstMovedId = page.getNestedFolderId(data.sourceOneFolderName);
    const secondMovedId = page.getNestedFolderId(data.sourceTwoFolderName);

    // Шаги 1–5: открыть source 2 и перенести "AA-900551" в target.
    await page.openFolderByName(data.sourceTwoFolderName);
    await page.checkText(page.currentFolderCrumb, data.sourceTwoFolderName);
    await page.performNestedMove(expected);

    // Шаг 6: открыть target.
    await page.openRootFolder(data.targetFolderName);
    await page.checkVisibility(
      [
        page.getFolderRow(data.nestedFolderName),
        page.getFolderRow(data.buildSuffixedName(1)),
        page.getFolderRow(data.buildSuffixedName(2)),
      ],
      expected.targetTable,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(originalId),
      'title',
      data.nestedFolderName,
      {},
      expected.targetNames,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(firstMovedId),
      'title',
      data.buildSuffixedName(1),
      {},
      expected.targetNames,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(secondMovedId),
      'title',
      data.buildSuffixedName(2),
      {},
      expectedResult,
    );
  }
}

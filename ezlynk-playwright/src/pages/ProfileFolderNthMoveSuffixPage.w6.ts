import { PROFILE_FOLDER_NTH_MOVE_SUFFIX as data } from '../testdata/profileFolderNthMoveSuffix.w6.js';
import {
  ProfileFolderMoveNameSuffixPage,
  type SameNameFolderNames,
} from './ProfileFolderMoveNameSuffixPage.w6.js';

type FolderNthMoveSuffixFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderNthMoveSuffixFixtures.w6.js').test>[2]
>[0];

/** Тексты пунктов Expected results одного переноса кейса AA-900552-001. */
type CheckedMoveExpected = {
  table: string;
  target: string;
  closed: string;
  gone: string;
};

/**
 * Номер N-го перенесённого одноимённого фолдера растёт на 1 (кейс AA-900552-001), только через UI:
 * свои строки ищутся прокруткой с догрузкой порций, id читаются из test-id строк,
 * Cleanup удаляет по id только папки этого прогона.
 */
export class ProfileFolderNthMoveSuffixPage extends ProfileFolderMoveNameSuffixPage {
  /**
   * Находит имена папок кейса AA-900552-001.
   * @returns Имена target, source 1, source 2 и вложенной папки.
   */
  protected override get folderNames(): SameNameFolderNames {
    return data;
  }

  /**
   * Находит имена корневых папок кейса AA-900552-001.
   * @returns Имена target и source 1–4 в порядке создания.
   */
  protected override get rootFolderNames(): string[] {
    return [
      data.targetFolderName,
      data.sourceOneFolderName,
      data.sourceTwoFolderName,
      data.sourceThreeFolderName,
      data.sourceFourFolderName,
    ];
  }

  /**
   * Переносит "AA-900552" из своей корневой папки-источника в target без проверок (подготовка):
   * папка открывается по маршруту с id из test-id её строки, без прокрутки корня Cal ID.
   * @param sourceName Имя корневой папки-источника.
   */
  async performPreparationMove(sourceName: string): Promise<void> {
    await this.openFolderById(this.getRootFolderId(sourceName));
    await this.checkText(this.currentFolderCrumb, sourceName);
    await this.hover(this.getFolderRow(data.nestedFolderName));
    await this.click(this.getFolderMenuButton(data.nestedFolderName));
    await this.click(this.getMenuItem(data.moveOption));
    await this.click(this.getTreeItem(data.targetFolderName).locator('.item-name').first());
    await this.submitMove();
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папки target и source 1–4,
   * в каждой — "AA-900552"; "AA-900552" из source 1 и source 2 по очереди перенесены в target
   * (там "AA-900552 (1)" и "AA-900552 (2)"); стартовая страница — корень Cal ID с видимой строкой source 3.
   */
  async prepareNthMoveFolders(): Promise<void> {
    await this.prepareSameNameFolders();
    await this.performPreparationMove(data.sourceOneFolderName);
    await this.performPreparationMove(data.sourceTwoFolderName);
    await this.openCalIdRootTable();
    await this.scrollToFolderRow(data.sourceThreeFolderName);
  }

  /**
   * Переносит "AA-900552" из открытой папки-источника в target через 3dot → "Move" с проверками кейса.
   * @param expected Тексты пунктов Expected results этого переноса.
   */
  async performCheckedMove(expected: CheckedMoveExpected): Promise<void> {
    const nestedRow = this.getFolderRow(data.nestedFolderName);
    const targetItem = this.getTreeItem(data.targetFolderName);
    await this.checkVisibility(nestedRow, expected.table);

    await this.hover(nestedRow);
    await this.click(this.getFolderMenuButton(data.nestedFolderName));
    await this.click(this.getMenuItem(data.moveOption));

    await this.click(targetItem.locator('.item-name').first());
    await this.checkClass(targetItem, /\bselected\b/, expected.target);
    await this.checkVisibility(this.getTreeTick(targetItem), expected.target);

    await this.submitMove();
    await this.checkElementCount(this.moveModal, 0, expected.closed);
    await this.checkElementCount(nestedRow, 0, expected.gone);
  }

  /**
   * Сценарий AA-900552-001: "AA-900552" из source 3, затем из source 4 переносится в target,
   * где уже есть "AA-900552", "AA-900552 (1)" и "AA-900552 (2)".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNthMoveSuffix({
    folderPage: page,
    expectedResult,
  }: FolderNthMoveSuffixFixtures): Promise<void> {
    const { expected } = data;
    const thirdMovedId = page.getNestedFolderId(data.sourceThreeFolderName);
    const fourthMovedId = page.getNestedFolderId(data.sourceFourFolderName);
    const targetFolders = [
      { id: page.getNestedFolderId(data.targetFolderName), name: data.nestedFolderName },
      { id: page.getNestedFolderId(data.sourceOneFolderName), name: data.buildSuffixedName(1) },
      { id: page.getNestedFolderId(data.sourceTwoFolderName), name: data.buildSuffixedName(2) },
      { id: thirdMovedId, name: data.buildSuffixedName(3) },
      { id: fourthMovedId, name: data.buildSuffixedName(4) },
    ];

    // Шаги 1–5: открыть source 3 и перенести "AA-900552" в target.
    await page.openFolderByName(data.sourceThreeFolderName);
    await page.checkText(page.currentFolderCrumb, data.sourceThreeFolderName);
    await page.performCheckedMove({
      table: expected.sourceThreeTable,
      target: expected.sourceThreeTarget,
      closed: expected.sourceThreeClosed,
      gone: expected.sourceThreeGone,
    });

    // Шаги 6–10: открыть source 4 и перенести "AA-900552" в target.
    await page.openRootFolder(data.sourceFourFolderName);
    await page.performCheckedMove({
      table: expected.sourceFourTable,
      target: expected.sourceFourTarget,
      closed: expected.sourceFourClosed,
      gone: expected.sourceFourGone,
    });

    // Шаг 11: открыть target.
    await page.openRootFolder(data.targetFolderName);
    await page.checkVisibility(
      targetFolders.map(({ name }) => page.getFolderRow(name)),
      expected.targetTable,
    );
    for (const { id, name } of targetFolders) {
      await page.checkAttribute(
        page.getFolderNameLinkById(id),
        'title',
        name,
        {},
        expected.targetNames,
      );
    }
    const thirdSuffix = await page.readNameSuffix(thirdMovedId);
    const fourthSuffix = await page.readNameSuffix(fourthMovedId);
    await page.checkEqual(
      `${thirdSuffix}→${fourthSuffix}`,
      '3→4',
      'номера в скобках третьей и четвёртой перенесённых папок',
      expected.targetNames,
    );
    await page.checkEqual(
      fourthSuffix - thirdSuffix,
      1,
      'шаг номера в скобках между переносами',
      expectedResult,
    );
  }
}

import type { FolderOptionCaseData } from '../testdata/ecuProfileFolderMoveOption.js';
import { ECU_PROFILE_FOLDER_RENAME_OPTION as data } from '../testdata/ecuProfileFolderRenameOption.js';
import { EcuProfileFolderMoveOptionPage } from './EcuProfileFolderMoveOptionPage.js';

type FolderRenameOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFolderRenameOptionFixtures.js').test>[2]
>[0];

/** Меню 3dot папок кейса AA-900310-001 на вкладках PUBLIC и DRAFT корня Cal ID. */
export class EcuProfileFolderRenameOptionPage extends EcuProfileFolderMoveOptionPage {
  /**
   * Возвращает данные кейса AA-900310-001.
   * @returns Имена папок, опция "Rename" и тексты Expected results.
   */
  protected override get caseData(): FolderOptionCaseData {
    return data;
  }

  /**
   * Сценарий AA-900310-001: "Rename" есть в меню 3dot public-папки и draft-папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderRenameOption({
    folderPage: page,
    expectedResult,
  }: FolderRenameOptionFixtures): Promise<void> {
    await page.checkFolderOption(expectedResult);
  }
}

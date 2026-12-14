import type { Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_DELETE_OPTION as caseProfiles } from '../testdata/ecuProfileDeleteOption.js';
import { ECU_PROFILE_RENAME_OPTION as data } from '../testdata/ecuProfileRenameOption.js';
import { EcuProfileDeleteOptionPage } from './EcuProfileDeleteOptionPage.js';

type RenameOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRenameOptionFixtures.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Rename" в меню 3dot есть у собственных public- и draft-профилей
 * папки Cal ID F_SUPERDUTY_1112_67LCA и отсутствует у public-профиля техника B.
 */
export class EcuProfileRenameOptionPage extends EcuProfileDeleteOptionPage {
  /**
   * Проверяет, есть ли опция "Rename" в открытом дропдауне меню 3dot.
   * @param dropdown Контейнер дропдауна.
   * @param present Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkRenameItem(dropdown: Locator, present: boolean, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.renameOption}, отображается=${present}]`,
      async () => {
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
        const items = dropdown.locator('app-context-menu-item');
        await expect(items.filter({ hasText: data.lastMenuItem })).toBeVisible();
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        if (present) expect(titles, `Пункты дропдауна ${dropdown}`).toContain(data.renameOption);
        else expect(titles, `Пункты дропдауна ${dropdown}`).not.toContain(data.renameOption);
      },
      expectedResult,
    );
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1), открывает меню и проверяет
   * наличие или отсутствие опции "Rename" (2.1), затем закрывает дропдаун.
   * @param row Строка профиля.
   * @param present Должна ли опция "Rename" отображаться.
   * @param expectedResult Пункт 2.1 Expected results кейса.
   */
  async checkRowRenameOption(
    row: Locator,
    present: boolean,
    expectedResult: string,
  ): Promise<void> {
    // Шаг 1: навести курсор на профиль.
    await this.scrollToCaseRow(row);
    await this.hover(row);
    await this.checkVisibility(this.getMenuButton(row), data.expected.menuButton);
    // Шаг 2: нажать кнопку 3dot профиля.
    await this.click(this.getMenuButton(row));
    await this.checkVisibility(this.getDropdown(row));
    await this.checkRenameItem(this.getDropdown(row), present, expectedResult);
    await this.closeMenus();
  }

  /**
   * Сценарий AA-900303-001: ховер по каждому профилю кейса показывает кнопку 3dot; опция "Rename"
   * есть у собственных public- и draft-профилей и отсутствует у профиля техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRenameOnlyForOwner({
    renameOptionPage: page,
    expectedResult,
  }: RenameOptionFixtures): Promise<void> {
    // Собственный public-профиль "AAT-REAL ECMTCM 1" на вкладке PUBLIC: "Rename" есть.
    await page.checkRowRenameOption(page.publicRow, true, expectedResult);

    // Public-профиль техника B "AAT-REAL B rated" на вкладке PUBLIC: "Rename" нет.
    await page.checkRowRenameOption(page.sharedRow, false, expectedResult);

    // Собственный draft-профиль на вкладке DRAFT той же папки Cal ID: "Rename" есть.
    await page.openCaseRow('draft', page.draftRow, caseProfiles.draftProfile.name);
    await page.checkRowRenameOption(page.draftRow, true, expectedResult);
  }
}

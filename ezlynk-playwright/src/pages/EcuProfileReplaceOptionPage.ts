import type { Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_REPLACE_OPTION as data } from '../testdata/ecuProfileReplaceOption.js';
import { EcuProfilePublishOptionPage } from './EcuProfilePublishOptionPage.js';

type ReplaceOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceOptionFixtures.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Replace profile" в меню 3dot есть у public-профиля папки Cal ID
 * F_SUPERDUTY_1112_67LCA и отсутствует у draft-профиля той же папки.
 */
export class EcuProfileReplaceOptionPage extends EcuProfilePublishOptionPage {
  /**
   * Проверяет наличие или отсутствие опции "Replace profile" в открытом дропдауне меню 3dot.
   * @param dropdown Контейнер дропдауна.
   * @param shown Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkReplaceOption(dropdown: Locator, shown: boolean, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.replaceOption}, отображается=${shown}]`,
      async () => {
        const items = dropdown.locator('app-context-menu-item');
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля.
        await expect(items.filter({ hasText: data.lastMenuItem })).toBeVisible();
        if (shown) {
          await expect(
            items.filter({ hasText: new RegExp(`^\\s*${data.replaceOption}\\s*$`) }),
          ).toBeVisible();
          return;
        }
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        expect(titles, `Пункты дропдауна ${dropdown}`).not.toContain(data.replaceOption);
      },
      expectedResult,
    );
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1), открывает меню и проверяет
   * опцию "Replace profile" (2.1).
   * @param row Строка профиля.
   * @param shown Должна ли опция "Replace profile" отображаться.
   * @param expectedResult Пункт 2.1 Expected results кейса.
   */
  async checkRowReplaceOption(row: Locator, shown: boolean, expectedResult: string): Promise<void> {
    // Шаг 1: навести курсор на профиль.
    await this.scrollToCaseRow(row);
    await this.hover(row);
    await this.checkVisibility(this.getMenuButton(row), data.expected.menuButton);
    // Шаг 2: нажать кнопку 3dot профиля.
    await this.click(this.getMenuButton(row));
    await this.checkVisibility(this.getDropdown(row));
    await this.checkReplaceOption(this.getDropdown(row), shown, expectedResult);
  }

  /**
   * Сценарий AA-900305-001: ховер по public- и draft-профилю показывает кнопку 3dot; в дропдауне
   * public-профиля есть "Replace profile", в дропдауне draft-профиля — нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceOnlyForPublic({
    replaceOptionPage: page,
    expectedResult,
  }: ReplaceOptionFixtures): Promise<void> {
    // Public-профиль на вкладке PUBLIC: "Replace profile" есть.
    await page.checkRowReplaceOption(page.publicRow, true, expectedResult);
    await page.closeMenus();

    // Draft-профиль на вкладке DRAFT той же папки Cal ID: "Replace profile" нет.
    await page.openCaseRow('draft', page.draftRow, data.draftProfileName);
    await page.checkRowReplaceOption(page.draftRow, false, expectedResult);
  }
}

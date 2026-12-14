import type { Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w8-1.js';
import { ECU_PROFILE_DELETE_OPTION as caseProfiles } from '../testdata/ecuProfileDeleteOption.w8.js';
import { ECU_PROFILE_SHARE_OPTION as data } from '../testdata/ecuProfileShareOption.js';
import { EcuProfileDeleteOptionPage } from './EcuProfileDeleteOptionPage.w8.js';

type ShareOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileShareOptionFixtures.w8.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Share with technician" в меню 3dot есть у собственного public-профиля
 * папки Cal ID F_SUPERDUTY_1112_67LCA и отсутствует у public-профиля техника B и у собственного
 * draft-профиля.
 */
export class EcuProfileShareOptionPage extends EcuProfileDeleteOptionPage {
  /**
   * Возвращает собственный public-профиль кейса AA-900306-001.
   * @returns Профиль "AAT-REAL ECMTCM public" и компания владельца.
   */
  override get publicProfile(): { name: string; owner: string } {
    return data.publicProfile;
  }

  /**
   * Проверяет наличие или отсутствие опции "Share with technician" в открытом дропдауне меню 3dot.
   * @param dropdown Контейнер дропдауна.
   * @param shown Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkShareOption(dropdown: Locator, shown: boolean, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.shareOption}, отображается=${shown}]`,
      async () => {
        const items = dropdown.locator('app-context-menu-item');
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля.
        await expect(items.filter({ hasText: data.lastMenuItem })).toBeVisible();
        if (shown) {
          await expect(
            items.filter({ hasText: new RegExp(`^\\s*${data.shareOption}\\s*$`) }),
          ).toBeVisible();
          return;
        }
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        expect(titles, `Пункты дропдауна ${dropdown}`).not.toContain(data.shareOption);
      },
      expectedResult,
    );
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1), открывает меню и проверяет
   * опцию "Share with technician" (2.1), затем закрывает дропдаун.
   * @param row Строка профиля.
   * @param shown Должна ли опция "Share with technician" отображаться.
   * @param expectedResult Пункт 2.1 Expected results кейса.
   */
  async checkRowShareOption(row: Locator, shown: boolean, expectedResult: string): Promise<void> {
    // Шаг 1: навести курсор на профиль.
    await this.scrollToCaseRow(row);
    await this.hover(row);
    await this.checkVisibility(this.getMenuButton(row), data.expected.menuButton);
    // Шаг 2: нажать кнопку 3dot профиля.
    await this.click(this.getMenuButton(row));
    await this.checkVisibility(this.getDropdown(row));
    await this.checkShareOption(this.getDropdown(row), shown, expectedResult);
    await this.closeMenus();
  }

  /**
   * Сценарий AA-900306-001: ховер по каждому профилю кейса показывает кнопку 3dot; опция
   * "Share with technician" есть только у собственного public-профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkShareOnlyForOwnPublic({
    shareOptionPage: page,
    expectedResult,
  }: ShareOptionFixtures): Promise<void> {
    // Собственный public-профиль "AAT-REAL ECMTCM public" на вкладке PUBLIC: опция есть.
    await page.checkRowShareOption(page.publicRow, true, expectedResult);

    // Public-профиль техника B "AAT-REAL B rated" на вкладке PUBLIC: опции нет.
    await page.checkRowShareOption(page.sharedRow, false, expectedResult);

    // Собственный draft-профиль на вкладке DRAFT той же папки Cal ID: опции нет.
    await page.openCaseRow('draft', page.draftRow, caseProfiles.draftProfile.name);
    await page.checkRowShareOption(page.draftRow, false, expectedResult);
  }
}

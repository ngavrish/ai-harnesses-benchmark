import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_MOVE_OPTION as data } from '../testdata/ecuProfileMoveOption.js';
import { EcuProfilePublishOptionPage } from './EcuProfilePublishOptionPage.js';

type MoveOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMoveOptionFixtures.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Move" в меню 3dot профилей папки Cal ID F_SUPERDUTY_1112_67LCA
 * на вкладках PUBLIC и DRAFT.
 */
export class EcuProfileMoveOptionPage extends EcuProfilePublishOptionPage {
  /**
   * Находит строку public-профиля кейса.
   * @returns Локатор строки "AAT-REAL ECMTCM public".
   */
  override get publicRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.publicProfileName);
  }

  /**
   * Находит строку draft-профиля кейса.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  override get draftRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.draftProfileName);
  }

  /**
   * Проверяет, что в открытом дропдауне отображается опция "Move".
   * @param dropdown Локатор контейнера дропдауна.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkMoveOption(dropdown: Locator, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.moveOption}]`,
      async () => {
        const option = dropdown
          .locator('app-context-menu-item')
          .filter({ hasText: new RegExp(`^\\s*${data.moveOption}\\s*$`) });
        await expect(option, `Опция "${data.moveOption}" в дропдауне ${dropdown}`).toBeVisible();
      },
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC
   * с профилем "AAT-REAL ECMTCM public", дропдауны закрыты.
   */
  async prepareMoveCase(): Promise<void> {
    await this.logIn();
    await this.openCaseRow('public', this.publicRow, data.publicProfileName);
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900301-001: ховер по public- и draft-профилю показывает кнопку 3dot; в дропдаунах
   * обоих профилей отображается опция "Move".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMoveForPublicAndDraft({
    moveOptionPage: page,
    expectedResult,
  }: MoveOptionFixtures): Promise<void> {
    // Шаг 1: навести курсор на public-профиль на вкладке PUBLIC.
    await page.scrollToCaseRow(page.publicRow);
    await page.hover(page.publicRow);
    await page.checkVisibility(page.getMenuButton(page.publicRow), data.expected.menuButton);

    // Шаг 2: нажать 3dot public-профиля — "Move" отображается.
    await page.click(page.getMenuButton(page.publicRow));
    await page.checkVisibility(page.getDropdown(page.publicRow), expectedResult);
    await page.checkMoveOption(page.getDropdown(page.publicRow), expectedResult);
    await page.closeMenus();

    // Шаг 1: навести курсор на draft-профиль на вкладке DRAFT той же папки Cal ID.
    await page.openCaseRow('draft', page.draftRow, data.draftProfileName);
    await page.hover(page.draftRow);
    await page.checkVisibility(page.getMenuButton(page.draftRow), data.expected.menuButton);

    // Шаг 2: нажать 3dot draft-профиля — "Move" отображается.
    await page.click(page.getMenuButton(page.draftRow));
    await page.checkVisibility(page.getDropdown(page.draftRow), expectedResult);
    await page.checkMoveOption(page.getDropdown(page.draftRow), expectedResult);
  }
}

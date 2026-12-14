import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w8-1.js';
import { ECU_PROFILE_DELETE_OPTION as data } from '../testdata/ecuProfileDeleteOption.w8.js';
import { EcuProfilePublishOptionPage } from './EcuProfilePublishOptionPage.w8.js';

type DeleteOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDeleteOptionFixtures.w8.js').test>[2]
>[0];

type CaseProfile = { name: string; owner: string };

/**
 * Раздел "ECU Profiles": опция "Delete" в меню 3dot собственного public-, расшаренного public- и
 * собственного draft-профиля папки Cal ID F_SUPERDUTY_1112_67LCA.
 */
export class EcuProfileDeleteOptionPage extends EcuProfilePublishOptionPage {
  /**
   * Возвращает собственный public-профиль кейса; наследники подменяют профиль.
   * @returns Имя профиля и компания владельца.
   */
  get publicProfile(): CaseProfile {
    return data.publicProfile;
  }

  /**
   * Находит строку собственного public-профиля кейса.
   * @returns Локатор строки собственного public-профиля.
   */
  override get publicRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, this.publicProfile.name);
  }

  /**
   * Находит строку public-профиля, расшаренного технику A техником B.
   * @returns Локатор строки "AAT-REAL B rated".
   */
  get sharedRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.sharedProfile.name);
  }

  /**
   * Находит строку собственного draft-профиля кейса.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  override get draftRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.draftProfile.name);
  }

  /**
   * Находит название компании владельца в столбце "Owner" строки профиля.
   * @param row Строка профиля.
   * @returns Локатор названия компании.
   */
  getOwnerCompany(row: Locator): Locator {
    return row.locator('app-ecu-profile-owner > .overflow-ellipsis');
  }

  /**
   * Проверяет данные кейса: в столбце "Owner" строки профиля указана ожидаемая компания.
   * @param row Строка профиля.
   * @param profile Имя профиля и компания владельца из данных кейса.
   */
  async validateOwner(row: Locator, profile: CaseProfile): Promise<void> {
    await this.waitFor(this.getOwnerCompany(row));
    await test.step(`Проверить владельца профиля кейса [профиль=${profile.name}, владелец=${profile.owner}]`, async () => {
      const owner = ((await this.getOwnerCompany(row).textContent()) ?? '').trim();
      if (owner !== profile.owner)
        throw new Error(
          `Данные кейса: владелец "${profile.name}" — "${owner}", а не "${profile.owner}"`,
        );
    });
  }

  /**
   * Проверяет, что в открытом дропдауне отображается опция "Delete".
   * @param dropdown Локатор контейнера дропдауна.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkDeleteOption(dropdown: Locator, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.deleteOption}]`,
      async () => {
        const option = dropdown
          .locator('app-context-menu-item')
          .filter({ hasText: new RegExp(`^\\s*${data.deleteOption}\\s*$`) });
        await expect(option, `Опция "${data.deleteOption}" в дропдауне ${dropdown}`).toBeVisible();
      },
      expectedResult,
    );
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1), открывает меню и проверяет
   * опцию "Delete" (2.1), затем закрывает дропдаун.
   * @param row Строка профиля.
   * @param expectedResult Пункт 2.1 Expected results кейса.
   */
  async checkRowDeleteOption(row: Locator, expectedResult: string): Promise<void> {
    await this.scrollToCaseRow(row);
    await this.hover(row);
    await this.checkVisibility(this.getMenuButton(row), data.expected.menuButton);
    await this.click(this.getMenuButton(row));
    await this.checkVisibility(this.getDropdown(row), expectedResult);
    await this.checkDeleteOption(this.getDropdown(row), expectedResult);
    await this.closeMenus();
  }

  /**
   * Выполняет Preconditions: вход техником A, проверка draft-профиля в папке Cal ID вкладки DRAFT,
   * затем папка Cal ID вкладки PUBLIC с собственным и расшаренным профилями; дропдауны закрыты.
   */
  async prepareDeleteCase(): Promise<void> {
    await this.logIn();
    await this.openCaseRow('draft', this.draftRow, data.draftProfile.name);
    await this.validateOwner(this.draftRow, data.draftProfile);
    await this.openCaseRow('public', this.sharedRow, data.sharedProfile.name);
    await this.validateOwner(this.sharedRow, data.sharedProfile);
    await this.scrollToCaseRow(this.publicRow);
    await this.validateOwner(this.publicRow, this.publicProfile);
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900302-001: ховер по каждому профилю кейса показывает кнопку 3dot; в дропдауне
   * каждого профиля отображается опция "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeleteForEveryProfile({
    deleteOptionPage: page,
    expectedResult,
  }: DeleteOptionFixtures): Promise<void> {
    // Шаги 1–2: собственный public-профиль "AAT-REAL ECMTCM 1" на вкладке PUBLIC.
    await page.checkRowDeleteOption(page.publicRow, expectedResult);

    // Шаги 1–2: расшаренный public-профиль "AAT-REAL B rated" на вкладке PUBLIC.
    await page.checkRowDeleteOption(page.sharedRow, expectedResult);

    // Шаги 1–2: собственный draft-профиль на вкладке DRAFT той же папки Cal ID.
    await page.openCaseRow('draft', page.draftRow, data.draftProfile.name);
    await page.checkRowDeleteOption(page.draftRow, expectedResult);
  }
}

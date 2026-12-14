import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w8-1.js';
import { ECU_PROFILE_PUBLISH_OPTION as data } from '../testdata/ecuProfilePublishOption.w8.js';
import { EcuProfileRowMenuPage } from './EcuProfileRowMenuPage.w8.js';

type PublishOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishOptionFixtures.w8.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Publish" в меню 3dot профилей папки Cal ID F_SUPERDUTY_1112_67LCA
 * на вкладках PUBLIC и DRAFT.
 */
export class EcuProfilePublishOptionPage extends EcuProfileRowMenuPage {
  /**
   * Находит строку public-профиля кейса.
   * @returns Локатор строки "AAT-REAL ECMTCM public".
   */
  get publicRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.publicProfileName);
  }

  /**
   * Находит строку draft-профиля кейса.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  get draftRow(): Locator {
    return this.getRow(data.profileRowTestIdPrefix, data.draftProfileName);
  }

  /**
   * Находит кнопку с иконкой 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор кнопки меню.
   */
  getMenuButton(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит дропдаун меню 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор контейнера дропдауна.
   */
  getDropdown(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Проверяет наличие или отсутствие опции среди пунктов открытого дропдауна.
   * @param dropdown Локатор контейнера дропдауна.
   * @param shown Ожидается ли опция в дропдауне.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkPublishOption(dropdown: Locator, shown: boolean, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.publishOption}, отображается=${shown}]`,
      async () => {
        await expect(dropdown.locator('app-context-menu-item').first()).toBeVisible();
        const titles = await dropdown
          .locator('app-context-menu-item')
          .evaluateAll((elements) =>
            elements.map((element) => (element as HTMLElement).innerText.trim()),
          );
        if (shown) expect(titles, `Пункты дропдауна ${dropdown}`).toContain(data.publishOption);
        else expect(titles, `Пункты дропдауна ${dropdown}`).not.toContain(data.publishOption);
      },
      expectedResult,
    );
  }

  /**
   * Открывает вкладку папки Cal ID сразу у строки профиля кейса (сортировка по имени по убыванию,
   * догрузка порций прокруткой) и прокручивает таблицу до неё.
   * @param folder Вкладка раздела: public или draft.
   * @param row Строка профиля кейса.
   * @param name Имя профиля для сообщения об ошибке данных.
   */
  async openCaseRow(folder: 'public' | 'draft', row: Locator, name: string): Promise<void> {
    await this.openFolderAtRow(folder, row);
    await this.scrollToCaseRow(row);
    await test.step(`Проверить строку кейса [CalId=${data.calId}, вкладка=${folder}, профиль=${name}]`, async () => {
      const count = await row.count();
      if (count !== 1)
        throw new Error(
          `Данные кейса: на вкладке ${folder} папки ${data.calId} профилей "${name}": ${count}`,
        );
    });
  }

  /**
   * Выполняет Preconditions: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC
   * с профилем "AAT-REAL ECMTCM public", дропдауны закрыты.
   */
  async preparePublishCase(): Promise<void> {
    await this.logIn();
    await this.openCaseRow('public', this.publicRow, data.publicProfileName);
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900299-001: ховер по public- и draft-профилю показывает кнопку 3dot; в дропдауне
   * draft-профиля есть "Publish", в дропдауне public-профиля — нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublishOnlyForDraft({
    publishOptionPage: page,
    expectedResult,
  }: PublishOptionFixtures): Promise<void> {
    // Шаг 1: навести курсор на public-профиль на вкладке PUBLIC.
    await page.scrollToCaseRow(page.publicRow);
    await page.hover(page.publicRow);
    await page.checkVisibility(page.getMenuButton(page.publicRow), data.expected.menuButton);

    // Шаг 2: нажать 3dot public-профиля — "Publish" отсутствует.
    await page.click(page.getMenuButton(page.publicRow));
    await page.checkVisibility(page.getDropdown(page.publicRow), expectedResult);
    await page.checkPublishOption(page.getDropdown(page.publicRow), false, expectedResult);
    await page.closeMenus();

    // Шаг 1: навести курсор на draft-профиль на вкладке DRAFT той же папки Cal ID.
    await page.openCaseRow('draft', page.draftRow, data.draftProfileName);
    await page.hover(page.draftRow);
    await page.checkVisibility(page.getMenuButton(page.draftRow), data.expected.menuButton);

    // Шаг 2: нажать 3dot draft-профиля — "Publish" отображается.
    await page.click(page.getMenuButton(page.draftRow));
    await page.checkVisibility(page.getDropdown(page.draftRow), expectedResult);
    await page.checkPublishOption(page.getDropdown(page.draftRow), true, expectedResult);
  }
}

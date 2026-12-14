import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w8-1.js';
import { ECU_PROFILE_ROW_MENU as data } from '../testdata/ecuProfileRowMenu.w8.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.w8-1.js';

type RowMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRowMenuFixtures.w8.js').test>[2]
>[0];

/** Раздел "ECU Profiles": меню 3dot строк ECU-профиля и вложенной папки в папке Cal ID вкладки PUBLIC. */
export class EcuProfileRowMenuPage extends EcuProfileCanCommandPage {
  /**
   * Находит строку таблицы папки Cal ID по префиксу test-id и точному имени.
   * @param testIdPrefix Префикс test-id строки: ecu_profile_id_ или ecu_folder_id_.
   * @param name Точное имя профиля или папки.
   * @returns Локатор строки таблицы.
   */
  getRow(testIdPrefix: string, name: string): Locator {
    return this.page.locator(`app-table-body-row[test-id^="${testIdPrefix}"]`).filter({
      has: this.page.locator(`.profile-name-link[title="${name}"]`),
    });
  }

  /**
   * Находит все строки таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку ECU-профиля кейса.
   * @returns Локатор строки профиля "AAT-REAL ECMTCM 1".
   */
  get profileRow(): Locator {
    return this.getRow(data.rowTestIdPrefix.profile, data.profileName);
  }

  /**
   * Находит строку вложенной папки кейса.
   * @returns Локатор строки папки "AAT-REAL pub 5".
   */
  get folderRow(): Locator {
    return this.getRow(data.rowTestIdPrefix.folder, data.folderName);
  }

  /**
   * Находит меню 3dot строки ECU-профиля.
   * @returns Локатор компонента меню профиля.
   */
  get profileMenu(): Locator {
    return this.profileRow.locator('app-ecu-profile-context-menu');
  }

  /**
   * Находит меню 3dot строки папки.
   * @returns Локатор компонента меню папки.
   */
  get folderMenu(): Locator {
    return this.folderRow.locator('app-ecu-profile-folder-context-menu');
  }

  /**
   * Находит кнопку с иконкой 3dot в строке ECU-профиля.
   * @returns Локатор кнопки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.profileMenu.locator('.dropdown-icon');
  }

  /**
   * Находит кнопку с иконкой 3dot в строке папки.
   * @returns Локатор кнопки меню папки.
   */
  get folderMenuButton(): Locator {
    return this.folderMenu.locator('.dropdown-icon');
  }

  /**
   * Находит дропдаун внутри компонента меню 3dot строки ECU-профиля.
   * @returns Локатор контейнера дропдауна меню профиля.
   */
  get profileDropdown(): Locator {
    return this.profileMenu.locator('.dropdown-container');
  }

  /**
   * Находит дропдаун внутри компонента меню 3dot строки папки.
   * @returns Локатор контейнера дропдауна меню папки.
   */
  get folderDropdown(): Locator {
    return this.folderMenu.locator('.dropdown-container');
  }

  /**
   * Находит открытые дропдауны меню 3dot профилей и папок в строках таблицы папки.
   * @returns Локатор контейнеров дропдаунов.
   */
  get openDropdowns(): Locator {
    return this.tableRows.locator(
      'app-ecu-profile-context-menu .dropdown-container, ' +
        'app-ecu-profile-folder-context-menu .dropdown-container',
    );
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун (Escape не закрывает).
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Проверяет, что дропдаун содержит ровно ожидаемые действия в заданном порядке.
   * @param dropdown Локатор контейнера дропдауна.
   * @param expected Ожидаемые подписи пунктов.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkMenuItems(dropdown: Locator, expected: string[], expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить пункты дропдауна [локатор=${dropdown}, ожидается=${expected.join(', ')}]`,
      async () => {
        const items = dropdown.locator('app-context-menu-item');
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        expect(titles, `Пункты дропдауна ${dropdown}`).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Прокручивает таблицу папки, пока бесконечная прокрутка не подгрузит строку.
   * @param row Строка таблицы.
   * @param timeoutMs Время на подгрузку строки; по умолчанию — общий тайм-аут загрузки.
   */
  async scrollToCaseRow(row: Locator, timeoutMs: number = data.loadTimeoutMs): Promise<void> {
    await this.waitFor(this.tableRows.first());
    await test.step(`Прокрутить таблицу до строки [локатор=${row}]`, async () => {
      await expect(async () => {
        if (!(await row.count())) {
          const last = this.tableRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await row.scrollIntoViewIfNeeded();
      }).toPass({ timeout: timeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, папка Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC
   * с ECU-профилем "AAT-REAL ECMTCM 1" и вложенной папкой "AAT-REAL pub 5", дропдауны закрыты.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    // Папка открывается сразу у строки профиля (сортировка по имени по убыванию, догрузка порций).
    await this.openFolderAtRow('public', this.profileRow);
    await this.scrollToCaseRow(this.profileRow);
    await this.scrollToCaseRow(this.folderRow);
    await test.step(`Проверить строки кейса в папке [CalId=${data.calId}, профиль=${data.profileName}, вложенная-папка=${data.folderName}]`, async () => {
      const profiles = await this.profileRow.count();
      const folders = await this.folderRow.count();
      if (profiles !== 1 || folders !== 1)
        throw new Error(
          `Данные кейса: в папке ${data.calId} профилей "${data.profileName}": ${profiles}, ` +
            `папок "${data.folderName}": ${folders}`,
        );
    });
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Закрывает открытый дропдаун меню 3dot кликом по заголовку портала; без открытого — ничего не делает.
   * Используется на шаге 3 сценария и в Cleanup.
   */
  async closeMenus(): Promise<void> {
    if (!(await this.openDropdowns.count())) return;
    await this.click(this.portalTitle);
    await test.step(`Дождаться закрытия дропдауна [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900297-001: ховер по строкам ECU-профиля и папки показывает кнопку 3dot;
   * клик по ней открывает в этой строке дропдаун с действиями профиля или папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRowMenus({
    rowMenuPage: page,
    expectedResult,
  }: RowMenuFixtures): Promise<void> {
    // Шаг 1: навести курсор на строку ECU-профиля.
    // На стенде 3dot виден и без ховера: 1.1 проверяет наличие после ховера, не появление.
    await page.scrollToCaseRow(page.profileRow);
    await page.hover(page.profileRow);
    await page.checkVisibility(page.profileMenuButton, data.expected.profileButton);

    // Шаг 2: нажать кнопку 3dot профиля.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.profileDropdown, data.expected.profileMenu);
    await page.checkMenuItems(page.profileDropdown, data.profileActions, data.expected.profileMenu);

    // Шаг 3: закрыть дропдаун.
    await page.closeMenus();

    // Шаг 4: навести курсор на строку папки.
    await page.scrollToCaseRow(page.folderRow);
    await page.hover(page.folderRow);
    await page.checkVisibility(page.folderMenuButton, data.expected.folderButton);

    // Шаг 5: нажать кнопку 3dot папки.
    await page.click(page.folderMenuButton);
    await page.checkVisibility(page.folderDropdown, expectedResult);
    await page.checkMenuItems(page.folderDropdown, data.folderActions, expectedResult);
  }
}

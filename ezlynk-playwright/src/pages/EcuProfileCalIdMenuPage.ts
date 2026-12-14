import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAL_ID_MENU as data } from '../testdata/ecuProfileCalIdMenu.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type CalIdMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdMenuFixtures.js').test>[2]
>[0];

/** Строка первой папки Cal ID, запомненная при подготовке. */
type FirstFolder = { rowTestId: string; calId: string };

/** Раздел "ECU Profiles": кнопки и меню 3dot строки папки Cal ID на вкладке PUBLIC. */
export class EcuProfileCalIdMenuPage extends EcuProfileTabCountersPage {
  private firstFolder?: FirstFolder;

  /**
   * Возвращает первую папку Cal ID, запомненную при подготовке.
   * @returns test-id строки и Cal ID папки.
   */
  get folder(): FirstFolder {
    if (!this.firstFolder)
      throw new Error('Первая папка Cal ID не записана: подготовка не выполнена');
    return this.firstFolder;
  }

  /**
   * Находит строку первой папки Cal ID по её test-id.
   * @returns Локатор строки таблицы.
   */
  get folderRow(): Locator {
    return this.page.locator(`app-table-body-row[test-id="${this.folder.rowTestId}"]`);
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке папки.
   * @returns Локатор кнопки добавления профиля.
   */
  get addProfileButton(): Locator {
    return this.folderRow.locator(
      `app-button.profiles-create-button[test-id="add-button_${this.folder.calId}"]`,
    );
  }

  /**
   * Находит меню 3dot строки папки.
   * @returns Локатор компонента меню папки Cal ID.
   */
  get folderMenu(): Locator {
    return this.folderRow.locator(
      `app-calid-context-menu[test-id="context-menu_${this.folder.calId}"]`,
    );
  }

  /**
   * Находит кнопку с иконкой 3dot в строке папки.
   * @returns Локатор кнопки меню.
   */
  get menuButton(): Locator {
    return this.folderMenu.locator('.dropdown-icon');
  }

  /**
   * Находит дропдаун меню 3dot строки папки.
   * @returns Локатор контейнера дропдауна.
   */
  get menuDropdown(): Locator {
    return this.folderMenu.locator('.dropdown-container');
  }

  /**
   * Находит пункт "View demo" дропдауна меню 3dot.
   * @returns Локатор подписи пункта.
   */
  get viewDemoItem(): Locator {
    return this.menuDropdown
      .locator('app-context-menu-item .title')
      .filter({ hasText: data.viewDemoText });
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун (Escape не закрывает).
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)" раздела "ECU Profiles"
   * и запись первой папки Cal ID таблицы.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    const total = await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    if (total === 0) throw new Error('Данные кейса: на вкладке PUBLIC нет папок Cal ID');
    this.firstFolder =
      await test.step(`Запомнить первую папку Cal ID [локатор=${this.calIdRows.first()}]`, async () => {
        const row = this.calIdRows.first();
        const rowTestId = await row.getAttribute('test-id');
        const calId = (await row.locator('.calid-name').textContent())?.trim();
        if (!rowTestId || !calId)
          throw new Error('Данные кейса: у первой строки нет test-id или Cal ID');
        return { rowTestId, calId };
      });
    await test.step(`Дождаться закрытого дропдауна [локатор=${this.menuDropdown}]`, async () => {
      await this.menuDropdown.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Cleanup: закрывает открытый дропдаун меню 3dot кликом по заголовку портала.
   */
  async closeMenu(): Promise<void> {
    if (!this.firstFolder || !(await this.menuDropdown.isVisible())) return;
    await this.click(this.portalTitle);
    await test.step(`Дождаться закрытия дропдауна [локатор=${this.menuDropdown}]`, async () => {
      await this.menuDropdown.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900260-001: ховер по первой папке Cal ID показывает "Add ECU Profile" и 3dot;
   * клик по 3dot открывает дропдаун с пунктом "View demo".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdMenu({
    calIdMenuPage: page,
    expectedResult,
  }: CalIdMenuFixtures): Promise<void> {
    // Шаг 1: навести курсор на первую папку Cal ID.
    // На стенде обе кнопки видны и без ховера: 1.1 проверяет наличие после ховера, не появление.
    await page.hover(page.folderRow);
    await page.checkVisibility(
      [page.addProfileButton, page.menuButton],
      data.expected.hoverButtons,
    );
    await page.checkText(page.addProfileButton, data.addButtonText, data.expected.hoverButtons);

    // Шаг 2: нажать кнопку 3dot этой папки.
    await page.click(page.menuButton);
    await page.checkVisibility(page.menuDropdown, expectedResult);
    await page.checkVisibility(page.viewDemoItem, expectedResult);
  }
}

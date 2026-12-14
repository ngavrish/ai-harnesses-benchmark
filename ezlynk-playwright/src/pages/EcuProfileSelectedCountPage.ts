import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SELECTED_COUNT as data } from '../testdata/ecuProfileSelectedCount.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type SelectedCountFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSelectedCountFixtures.js').test>[2]
>[0];

/** Таблица собственной папки Cal ID на вкладке PUBLIC: счётчик выбранных элементов и иконки перемещения и удаления (кейс AA-900566-001). */
export class EcuProfileSelectedCountPage extends ProfileFolderCreationPage {
  /** Имя папки-таблицы, созданной тестом в Preconditions (для Cleanup). */
  createdContainer: string | undefined;

  /**
   * Находит все отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит счётчик выбранных элементов панели действий.
   * @returns Локатор текста "N items selected".
   */
  get selectedCount(): Locator {
    return this.page.locator('.actions-bar .selected-count');
  }

  /**
   * Находит кнопку с иконкой стрелки (перемещение) панели действий.
   * @returns Локатор кнопки перемещения.
   */
  get moveActionButton(): Locator {
    return this.page.locator('.actions-bar .move-action');
  }

  /**
   * Находит кнопку с иконкой корзины (удаление) панели действий.
   * @returns Локатор кнопки удаления.
   */
  get deleteActionButton(): Locator {
    return this.page.locator('.actions-bar .delete-action');
  }

  /**
   * Находит чекбокс в заголовке таблицы.
   * @returns Локатор чекбокса заголовка.
   */
  get headerCheckbox(): Locator {
    return this.page.locator('app-table-header-row app-check-box');
  }

  /**
   * Находит установленные чекбоксы строк таблицы.
   * @returns Локатор отмеченных иконок чекбоксов строк.
   */
  get checkedRowIcons(): Locator {
    return this.listRows.locator('app-check-box .icon.checked');
  }

  /**
   * Находит чекбокс строки папки текущей таблицы.
   * @param name Имя папки.
   * @returns Локатор чекбокса строки.
   */
  getRowCheckbox(name: string): Locator {
    return this.getFolderRow(name).locator('app-check-box');
  }

  /**
   * Проверяет непрозрачность элемента (CSS opacity) с настроенными повторами.
   * @param locator Локатор проверяемого элемента.
   * @param expected Ожидаемое значение opacity.
   * @param expectedResult Текст пункта Expected results для шага проверки.
   */
  async checkOpacity(locator: Locator, expected: string, expectedResult?: string): Promise<void> {
    await this.verify(
      `Проверить непрозрачность элемента [локатор=${locator}, ожидается=${expected}]`,
      () => expect(locator).toHaveCSS('opacity', expected),
      expectedResult,
    );
  }

  /**
   * Проверяет, что кнопка неактивна: полупрозрачная и нажатие не открывает окно.
   * @param locator Локатор кнопки панели действий.
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkActionInactive(locator: Locator, expectedResult: string): Promise<void> {
    await this.checkClass(locator, data.disabledClass, expectedResult);
    await this.checkOpacity(locator, data.inactiveOpacity, expectedResult);
    await this.click(locator);
    await this.checkElementCount(this.modal, 0, expectedResult);
  }

  /**
   * Проверяет, что кнопка активна: без класса disabled-action и непрозрачная.
   * @param locator Локатор кнопки панели действий.
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkActionActive(locator: Locator, expectedResult: string): Promise<void> {
    await this.checkClass(locator, data.enabledClass, expectedResult);
    await this.checkOpacity(locator, data.activeOpacity, expectedResult);
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку папки.
   * @param name Имя папки.
   */
  async scrollToFolderRow(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    await test.step(`Прокрутить таблицу до строки папки [папка=${name}]`, async () => {
      await expect(async () => {
        if ((await row.count()) > 0) return;
        const lastRow = this.listRows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.wheelStepPx);
        await expect(row).toHaveCount(1, { timeout: data.scrollWaitMs });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Создаёт папку в текущей папке через "+ New" → "Create folder".
   * @param name Имя папки с меткой прогона.
   * @param folderId Id текущей подпапки; без него — корень Cal ID.
   */
  async createFolder(name: string, folderId?: number): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder(folderId);
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Открывает папку-таблицу кейса из корня Cal ID.
   * @returns Id открытой папки.
   */
  async openContainer(): Promise<number> {
    await this.scrollToFolderRow(data.containerName);
    await this.click(this.getFolderRow(data.containerName).locator('.profile-name-link'));
    await this.checkUrl(this.page, data.folderUrl);
    await this.waitFor(this.newButton);
    const match = data.folderUrl.exec(new URL(this.page.url()).pathname);
    if (!match) throw new Error(`Не открыта папка ${data.containerName}`);
    return Number(match[1]);
  }

  /**
   * Выполняет Preconditions: вход техником A, собственная папка в корне Cal ID на вкладке PUBLIC
   * с двумя собственными папками внутри; открыта таблица этой папки, ни один элемент не выбран.
   */
  async prepareSelectedCount(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createFolder(data.containerName);
    this.createdContainer = data.containerName;
    const folderId = await this.openContainer();
    for (const name of data.itemNames) await this.createFolder(name, folderId);
    for (const name of data.itemNames) await this.waitFor(this.getFolderRow(name));
  }

  /**
   * Cleanup: снимает чекбокс в заголовке таблицы, если он установлен.
   */
  async clearHeaderCheckbox(): Promise<void> {
    if (!(await this.headerCheckbox.locator('.icon.checked').count())) return;
    await this.click(this.headerCheckbox);
    await this.checkElementCount(this.checkedRowIcons, 0);
  }

  /**
   * Cleanup: удаляет из корня Cal ID папку-таблицу этого прогона вместе с вложенными папками.
   */
  async removeContainer(): Promise<void> {
    const name = this.createdContainer;
    if (!name || !isRunName(name)) return;
    await this.openCalIdRoot();
    await this.scrollToFolderRow(name);
    await this.deleteFolder(name);
    this.createdContainer = undefined;
  }

  /**
   * Сценарий AA-900566-001: счётчик "N items selected" и активность иконок перемещения и удаления
   * соответствуют выбору: ничего, один элемент, все элементы чекбоксом заголовка.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSelectedCount({
    selectedCountPage: page,
    expectedResult,
  }: SelectedCountFixtures): Promise<void> {
    const firstItem = data.itemNames.slice(0, 1).join('');

    // Шаг 1: счётчик и кнопки без выбора.
    await page.checkText(page.selectedCount, data.noneSelected, data.expected.noneSelected);
    await page.checkActionInactive(page.moveActionButton, data.expected.noneSelected);
    await page.checkActionInactive(page.deleteActionButton, data.expected.noneSelected);

    // Шаг 2: чекбокс у одного элемента.
    await page.click(page.getRowCheckbox(firstItem));
    await page.checkText(page.selectedCount, data.oneSelected, data.expected.oneSelected);
    await page.checkActionActive(page.moveActionButton, data.expected.iconsActive);
    await page.checkActionActive(page.deleteActionButton, data.expected.iconsActive);

    // Шаг 3: снять чекбокс элемента ("0 items selected"), затем чекбокс заголовка.
    await page.click(page.getRowCheckbox(firstItem));
    await page.checkText(page.selectedCount, data.noneSelected);
    await page.click(page.headerCheckbox);
    await page.checkElementCount(page.listRows, data.itemNames.length, data.expected.allSelected);
    await page.checkElementCount(
      page.checkedRowIcons,
      data.itemNames.length,
      data.expected.allSelected,
    );
    await page.checkText(page.selectedCount, data.allSelected, expectedResult);
  }
}

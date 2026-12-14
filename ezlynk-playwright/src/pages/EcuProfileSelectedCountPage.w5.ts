import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_SELECTED_COUNT as data } from '../testdata/ecuProfileSelectedCount.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type SelectedCountFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSelectedCountFixtures.w5.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Таблица собственной папки Cal ID на вкладке PUBLIC: счётчик выбранных элементов и иконки перемещения
 * и удаления (кейс AA-900566-001). Только UI: своя строка ищется прокруткой таблицы, уборка — по id через 3dot.
 */
export class EcuProfileSelectedCountPage extends EcuProfileBinaryDownloadPage {
  /** Id папки-таблицы, созданной этим прогоном в Preconditions (для Cleanup). */
  createdContainerId: number | undefined;

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.createFolderOption) });
  }

  /**
   * Находит открытое модальное окно.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" модального окна.
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.modal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFooterButton(text: string): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder app-modal-footer app-button')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит все отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.listRows.filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Id папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.folderRowIdPrefix}${id}"]`,
    );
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
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   * @returns Ожидание успешного ответа.
   */
  startAppResponseWait(method: string, path: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname === path &&
        response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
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
   * Открывает корневую папку Cal ID на вкладке PUBLIC (имя по убыванию) и дожидается первой порции таблицы.
   */
  async openCalIdRoot(): Promise<void> {
    const listed = this.startAppResponseWait('GET', data.api.publicList);
    await this.openRoute(data.routes.publicRoot);
    await test.step(`Дождаться порции таблицы [путь=${data.api.publicList}]`, () => listed);
    await this.waitFor(this.newButton);
    await test.step(`Дождаться строк таблицы [локатор=${this.listRows}]`, () =>
      this.listRows.first().waitFor({ timeout: data.loadTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.listRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.listRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.listRows)
          .not.toHaveCount(shown, { timeout: data.loadTimeoutMs / data.listScrollAttempts })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Дожидается строки папки в таблице текущей папки, догружая порции прокруткой.
   * @param name Имя папки.
   * @returns Строка папки.
   */
  async waitForFolderRow(name: string): Promise<Locator> {
    const row = this.getFolderRow(name);
    await row
      .first()
      .waitFor({ timeout: data.loadTimeoutMs / data.listScrollAttempts })
      .catch(() => undefined);
    await this.scrollToListRow(row);
    await this.waitFor(row);
    return row;
  }

  /**
   * Читает id папки из test-id её строки в таблице.
   * @param row Строка папки.
   * @returns Id папки.
   */
  async readFolderId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.replace(data.folderRowIdPrefix, ''));
    if (!testId.startsWith(data.folderRowIdPrefix) || !Number.isInteger(id)) {
      throw new Error(`Строка папки без id: test-id=${testId}`);
    }
    return id;
  }

  /**
   * Создаёт папку в текущей папке через "+ New" → "Create folder" и дожидается её строки в таблице.
   * @param name Имя папки с меткой прогона.
   * @returns Строка созданной папки.
   */
  async createFolder(name: string): Promise<Locator> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.waitFor(this.folderNameInput);
    await this.fill(this.folderNameInput, name);
    const created = this.startAppResponseWait('POST', data.api.createFolder);
    await this.click(this.getFooterButton(data.createOption));
    await test.step(`Дождаться создания папки [путь=${data.api.createFolder}]`, () => created);
    await this.waitFor(this.modal, 'detached');
    return this.waitForFolderRow(name);
  }

  /**
   * Открывает папку-таблицу кейса из её строки в корне Cal ID.
   * @param row Строка папки-таблицы.
   */
  async openContainer(row: Locator): Promise<void> {
    await this.click(row.locator('.profile-name-link'));
    await this.checkUrl(this.page, data.folderUrl);
    await this.waitFor(this.newButton);
  }

  /**
   * Выполняет Preconditions: вход техником A, собственная папка в корне Cal ID на вкладке PUBLIC
   * с двумя собственными папками внутри; открыта таблица этой папки, ни один элемент не выбран.
   */
  async prepareSelectedCount(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    const container = await this.createFolder(data.containerName);
    this.createdContainerId = await this.readFolderId(container.first());
    await this.openContainer(container.first());
    for (const name of data.itemNames) await this.createFolder(name);
  }

  /**
   * Cleanup: снимает чекбокс в заголовке таблицы, если он установлен.
   */
  async clearHeaderCheckbox(): Promise<void> {
    if (this.page.isClosed()) return;
    if (!(await this.headerCheckbox.locator('.icon.checked').count())) return;
    await this.click(this.headerCheckbox);
    await this.checkElementCount(this.checkedRowIcons, 0);
  }

  /**
   * Cleanup: удаляет по id папку-таблицу этого прогона (вместе с вложенными папками) из корня Cal ID
   * через 3dot → "Delete" → "Delete". Если строки папки в корне нет, ничего не делает.
   */
  async removeContainer(): Promise<void> {
    const id = this.createdContainerId;
    if (id === undefined || this.page.isClosed()) return;
    await this.openCalIdRoot();
    const row = this.getFolderRowById(id);
    await this.scrollToListRow(row);
    if ((await row.count()) === 0) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.modal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getFooterButton(data.deleteOption));
    await test.step(`Дождаться удаления папки [id=${id}]`, () => deleted);
    await this.waitFor(row, 'detached');
    this.createdContainerId = undefined;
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

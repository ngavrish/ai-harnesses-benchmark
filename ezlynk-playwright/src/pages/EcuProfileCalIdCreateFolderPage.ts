import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAL_ID_CREATE_FOLDER as data } from '../testdata/ecuProfileCalIdCreateFolder.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type CreateFolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdCreateFolderFixtures.js').test>[2]
>[0];

/** Список корня папки Cal ID из ответа API портала. */
type FolderListBody = { folders?: Array<{ id?: unknown; name?: unknown; parentId?: unknown }> };

/**
 * Формирует регулярное выражение точного текста элемента.
 * @param text Ожидаемый текст.
 * @returns Шаблон текста без учёта пробелов по краям.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Раздел "ECU Profiles": создание папки через "+ New" → "Create folder" в первой папке Cal ID вкладки PUBLIC. */
export class EcuProfileCalIdCreateFolderPage extends EcuProfileTabCountersPage {
  private openedCalId?: string;

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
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
   * Находит заголовок модального окна "Create folder".
   * @returns Локатор заголовка окна.
   */
  get createFolderTitle(): Locator {
    return this.modal.locator('app-modal-title').filter({ hasText: data.modalTitle });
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
    return this.modal.locator('app-modal-footer app-button').filter({
      hasText: formatExactText(text),
    });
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
   * Находит строки папки с заданным именем в таблице текущей папки Cal ID.
   * @param name Имя папки.
   * @returns Локатор строк таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Возвращает Cal ID папки, открытой при подготовке.
   * @returns Значение Cal ID.
   */
  get calId(): string {
    if (!this.openedCalId) throw new Error('Папка Cal ID не открыта: подготовка не выполнена');
    return this.openedCalId;
  }

  /**
   * Подключает ожидание GET списка корня папки Cal ID до действия, которое его запрашивает.
   * @param calId Значение Cal ID папки.
   * @returns Ожидание ответа списка.
   */
  waitForFolderList(calId: string): Promise<Response> {
    const folderPath = `${tabData.api.public}/${calId}`.toLowerCase();
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          decodeURIComponent(url.pathname).toLowerCase() === folderPath &&
          url.searchParams.get('folderId') === null
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Дожидается списка корня папки Cal ID, её адреса и исчезновения спиннера.
   * @param calId Значение Cal ID папки.
   * @param listed Ожидание ответа списка, подключённое до перехода.
   * @returns Список корня папки из ответа API.
   */
  async waitForFolderPage(calId: string, listed: Promise<Response>): Promise<FolderListBody> {
    return test.step(`Дождаться содержимого папки Cal ID [папка=${calId}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Папка ${calId} не загрузилась: ${response.status()}`);
      await this.page.waitForURL(
        (url) =>
          decodeURIComponent(url.pathname) === `${tabData.routes.public}/${calId}` ||
          url.pathname === `${tabData.routes.public}/${encodeURIComponent(calId)}`,
        { timeout: data.loadTimeoutMs },
      );
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.newButton.waitFor({ timeout: data.loadTimeoutMs });
      return (await response.json()) as FolderListBody;
    });
  }

  /**
   * Открывает первую папку Cal ID таблицы вкладки PUBLIC кликом по её названию.
   * @returns Список корня папки из ответа API.
   */
  async openFirstCalId(): Promise<FolderListBody> {
    const nameCell = this.calIdRows.first().locator('.calid-name');
    const text = await test.step(`Прочитать первый Cal ID таблицы [локатор=${nameCell}]`, () =>
      nameCell.textContent());
    const calId = (text ?? '').trim();
    if (!calId) throw new Error('Первая строка таблицы PUBLIC не содержит Cal ID');
    this.openedCalId = calId;
    const listed = this.waitForFolderList(calId);
    await this.click(nameCell);
    return this.waitForFolderPage(calId, listed);
  }

  /**
   * Открывает по адресу папку Cal ID, выбранную при подготовке (Cleanup после любой страницы теста).
   * @returns Список корня папки из ответа API.
   */
  async openPreparedCalId(): Promise<FolderListBody> {
    const calId = this.calId;
    const listed = this.waitForFolderList(calId);
    await this.openRoute(`${tabData.routes.public}/${encodeURIComponent(calId)}`);
    return this.waitForFolderPage(calId, listed);
  }

  /**
   * Удаляет одну папку с заданным именем через 3dot → "Delete" → "Delete" в окне предупреждения.
   * @param name Имя папки.
   */
  async deleteFolder(name: string): Promise<void> {
    // Дубли от прерванных прогонов удаляются по одному: берём первую строку и ждём, пока строк станет меньше.
    const rows = this.getFolderRow(name);
    await this.waitFor(rows.first());
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.modal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getFooterButton(data.deleteOption));
    await deleted;
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Удаляет из корня открытой папки Cal ID папки кейса текущего прогона (метка прогона, isRunName);
   * папки других прогонов, вариантов и общие папки стенда не трогает.
   * @param list Список корня папки из ответа API.
   */
  async deleteCaseFolders(list: FolderListBody): Promise<void> {
    const names = (list.folders ?? [])
      .filter((folder) => (folder.parentId ?? null) === null)
      .map((folder) => folder.name)
      .filter(
        (name): name is string =>
          typeof name === 'string' && name.startsWith(data.caseFolderName) && isRunName(name),
      );
    for (const name of names) await this.deleteFolder(name);
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)", первая папка Cal ID таблицы
   * и удаление оставшихся от прерванных прогонов папок "AA-900272-folder" этого варианта.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    await this.deleteCaseFolders(await this.openFirstCalId());
    // Test Data: папки кейса нет в открытой папке Cal ID до шага 1.
    await this.checkElementCount(this.getFolderRow(data.folderName), 0);
  }

  /**
   * Выполняет Cleanup: заново открывает папку Cal ID и удаляет папку кейса, если она есть.
   */
  async cleanUp(): Promise<void> {
    if (!this.openedCalId) return;
    await this.deleteCaseFolders(await this.openPreparedCalId());
  }

  /**
   * Нажимает "Create" и дожидается создания папки и обновлённого списка корня папки Cal ID.
   * @returns Список корня папки Cal ID после создания.
   */
  async submitFolder(): Promise<FolderListBody> {
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase() === data.api.createFolder.toLowerCase(),
    );
    const listed = this.waitForFolderList(this.calId);
    await this.click(this.getFooterButton(data.createButton));
    const response = await created;
    if (!response.ok()) throw new Error(`Папка не создана: ${response.status()}`);
    return test.step(`Дождаться списка папки Cal ID [папка=${this.calId}]`, async () => {
      const list = await listed;
      if (!list.ok()) throw new Error(`Список папки не обновился: ${list.status()}`);
      return (await list.json()) as FolderListBody;
    });
  }

  /**
   * Сценарий AA-900272-001: "+ New" → "Create folder" → имя "AA-900272-folder" → "Create"
   * добавляет папку в таблицу первой папки Cal ID вкладки PUBLIC.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCreateFolder({
    createFolderPage: page,
    expectedResult,
  }: CreateFolderFixtures): Promise<void> {
    // Шаг 1: "+ New".
    await page.click(page.newButton);
    await page.checkVisibility(page.createFolderOption, data.expected.dropdown);

    // Шаг 2: "Create folder".
    await page.click(page.createFolderOption);
    await page.checkVisibility(
      [page.createFolderTitle, page.folderNameInput, page.getFooterButton(data.createButton)],
      data.expected.modal,
    );

    // Шаги 3–4: имя папки и "Create".
    await page.fill(page.folderNameInput, data.folderName);
    const list = await page.submitFolder();
    await page.checkElementCount(page.modal, 0, data.expected.modalClosed);
    // 4.2: кейс требует только появления папки, позиция в таблице не проверяется.
    await page.checkContains(
      (list.folders ?? [])
        .filter((folder) => (folder.parentId ?? null) === null)
        .map((folder) => folder.name),
      data.folderName,
      'Список корня папки Cal ID после Create',
      expectedResult,
    );
    await page.checkElementCount(page.getFolderRow(data.folderName), 1, expectedResult);
    await page.checkVisibility(page.getFolderRow(data.folderName), expectedResult);
  }
}

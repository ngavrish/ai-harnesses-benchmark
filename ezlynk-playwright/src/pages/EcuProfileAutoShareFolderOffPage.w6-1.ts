import { errors, expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_OFF as data } from '../testdata/ecuProfileAutoShareFolderOff.w6-1.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type AutoShareFolderOffFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareFolderOffFixtures.w6-1.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного текста элемента без учёта пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Первая Cal ID вкладки PUBLIC: выключение автошары папки в окне "Auto Share Folder" (AA-900288-001). */
export class EcuProfileAutoShareFolderOffPage extends WebPageObject {
  /** Id папки кейса текущего прогона (из test-id её строки); известен после создания. */
  private folderId?: number;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит открытое модальное окно.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок открытого модального окна.
   * @returns Локатор текста заголовка.
   */
  get modalTitle(): Locator {
    return this.modal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку закрытия (X) модального окна.
   * @returns Локатор кнопки закрытия.
   */
  get modalCloseButton(): Locator {
    return this.modal.locator('app-modal-close-button');
  }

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
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.modal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит кнопку подвала модального окна по тексту.
   * @param text Текст кнопки ("Create", "Done", "Delete").
   * @returns Локатор кнопки.
   */
  getFooterButton(text: string): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder app-modal-footer app-button')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.tableRows.filter({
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
   * Находит строку папки кейса текущего прогона в таблице корня.
   * @returns Локатор строки таблицы.
   */
  get caseFolderRow(): Locator {
    if (this.folderId === undefined) throw new Error('Id папки кейса не определён подготовкой');
    return this.getFolderRowById(this.folderId);
  }

  /**
   * Находит подпись статуса в столбце "Auto Share" строки папки.
   * @param row Строка папки.
   * @returns Локатор подписи переключателя автошары папки.
   */
  getAutoShareStatus(row: Locator): Locator {
    return row.locator('app-autoshare-folder-switch app-text-switch label');
  }

  /**
   * Находит подпись радиокнопки модального окна "Auto Share Folder".
   * @param text Текст радиокнопки ("Auto share folder on" / "Auto share folder off").
   * @returns Локатор подписи радиокнопки.
   */
  getRadio(text: string): Locator {
    return this.modal.locator('app-radio .text').filter({ hasText: formatExactText(text) });
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса или его шаблон.
   * @returns Ожидание успешного ответа.
   */
  startAppResponseWait(method: string, path: string | RegExp): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        return (
          response.request().method() === method &&
          (typeof path === 'string' ? pathname === path : path.test(pathname)) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Дожидается выхода из выбора портала в портал техника.
   */
  async waitForPortal(): Promise<void> {
    await test.step(`Дождаться выхода в портал [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Нажимает "Access now" на выборе портала после загрузки пользователя (ссылок магазинов приложений).
   */
  async clickAccessNow(): Promise<void> {
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
  }

  /**
   * Выполняет вход техником A через форму входа. Стенд иногда теряет нажатие "Access now" и остаётся на выборе
   * портала дольше таймаута; тогда страница выбора перезагружается и "Access now" нажимается ещё раз.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    await this.clickAccessNow();
    try {
      await this.waitForPortal();
      return;
    } catch (error) {
      if (!(error instanceof errors.TimeoutError)) throw error;
      if (!new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) throw error;
    }
    await test.step(`Открыть заново выбор портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.reload({ timeout: data.loginTimeoutMs, waitUntil: 'networkidle' });
    });
    await this.clickAccessNow();
    await this.waitForPortal();
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC (сортировка по имени) и дожидается первой порции таблицы.
   */
  async openCalIdRoot(): Promise<void> {
    const listed = this.startAppResponseWait('GET', data.api.publicList);
    await this.openRoute(data.routes.publicRoot);
    await test.step(`Дождаться порции таблицы [путь=${data.api.publicList}]`, () => listed);
    await this.waitFor(this.newButton);
    await test.step(`Дождаться строк таблицы [локатор=${this.tableRows}]`, () =>
      this.tableRows.first().waitFor({ timeout: data.listTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: папки других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.tableRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.tableRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.tableRows)
          .not.toHaveCount(shown, { timeout: data.listTimeoutMs / data.listScrollAttempts })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Создаёт папку в текущей таблице через "+ New" → "Create folder" (подготовка без проверок).
   * @param name Имя папки.
   * @returns Строка созданной папки, уже отрисованная в таблице.
   */
  async createFolder(name: string): Promise<Locator> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameInput, name);
    const created = this.startAppResponseWait('POST', data.api.createFolder);
    const listed = this.startAppResponseWait('GET', data.api.publicList);
    await this.click(this.getFooterButton(data.createButton));
    await test.step(`Дождаться создания папки [путь=${data.api.createFolder}]`, () => created);
    await this.waitFor(this.modal, 'detached');
    // Таблица перезапрашивает список после создания; новая строка появляется после ответа.
    await test.step(`Дождаться обновления таблицы [путь=${data.api.publicList}]`, () => listed);
    const row = this.getFolderRow(name);
    await row
      .first()
      .waitFor({ timeout: data.listTimeoutMs / data.listScrollAttempts })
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
   * Открывает подпапку нажатием её имени в строке таблицы.
   * @param row Строка подпапки.
   */
  async openSubfolder(row: Locator): Promise<void> {
    await this.click(row.locator('.profile-name-link'));
    await this.checkUrl(this.page, data.routes.subfolder);
    await this.waitFor(this.newButton);
  }

  /**
   * Открывает корень Cal ID и догружает порции до строки папки кейса.
   */
  async openCaseFolderRow(): Promise<void> {
    await this.openCalIdRoot();
    await this.scrollToListRow(this.caseFolderRow);
    await this.waitFor(this.caseFolderRow);
  }

  /**
   * Нажимает "Done" окна "Auto Share Folder" и дожидается сохранения автошары папки.
   */
  async submitAutoShareFolder(): Promise<void> {
    const saved = this.startAppResponseWait('PUT', data.api.folderGeneric);
    await this.click(this.getFooterButton(data.doneButton));
    await test.step(`Дождаться сохранения автошары папки [путь=${data.api.folderGeneric}]`, () =>
      saved);
  }

  /**
   * Открывает окно "Auto Share Folder" нажатием статуса папки.
   * @param row Строка папки.
   */
  async openAutoShareFolderModal(row: Locator): Promise<void> {
    await this.click(this.getAutoShareStatus(row));
    await this.checkText(this.modalTitle, data.modalTitle);
  }

  /**
   * Выполняет Preconditions: вход техником A, в корне первой Cal ID вкладки PUBLIC папка кейса со статусом "ON",
   * внутри неё подпапка со статусом "OFF", и окно "Auto Share Folder", открытое нажатием статуса папки.
   */
  async prepareAutoShareFolderOff(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    const folderRow = await this.createFolder(data.folderName);
    this.folderId = await this.readFolderId(folderRow);
    await this.openAutoShareFolderModal(this.caseFolderRow);
    await this.click(this.getRadio(data.radioOn));
    await this.submitAutoShareFolder();
    await this.waitFor(this.modal, 'detached');
    await this.checkText(this.getAutoShareStatus(this.caseFolderRow), data.autoShareOn);
    await this.openSubfolder(this.caseFolderRow);
    const subfolderRow = await this.createFolder(data.subfolderName);
    await this.checkText(this.getAutoShareStatus(subfolderRow), data.autoShareOff);
    await this.openCaseFolderRow();
    await this.checkText(this.getAutoShareStatus(this.caseFolderRow), data.autoShareOn);
    await this.openAutoShareFolderModal(this.caseFolderRow);
  }

  /**
   * Удаляет свою папку по id через 3dot → "Delete" → "Delete" (подпапка удаляется вместе с ней).
   * Если строки папки в таблице корня нет, ничего не делает.
   * @param id Id папки, созданной этим прогоном.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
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
  }

  /**
   * Выполняет Cleanup: закрывает окно, если оно осталось открытым, и удаляет папку кейса этого прогона по id.
   */
  async cleanUpAutoShareFolderOff(): Promise<void> {
    if (this.page.isClosed()) return;
    if (await this.modalCloseButton.isVisible()) {
      await this.click(this.modalCloseButton);
      await this.waitFor(this.modal, 'detached');
    }
    if (this.folderId !== undefined) await this.deleteOwnFolderById(this.folderId);
  }

  /**
   * Сценарий AA-900288-001: "Auto share folder off" → "Done" выключает автошару только у папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareFolderOff({
    autoShareFolderOffPage: page,
    expectedResult,
  }: AutoShareFolderOffFixtures): Promise<void> {
    // Шаг 1: нажать тоггл "Auto share folder off".
    await page.click(page.getRadio(data.radioOff));

    // Проверка 1.1: тоггл отображает выключенное состояние.
    await page.checkClass(page.getRadio(data.radioOff), data.checkedClass, data.expected.toggleOff);

    // Шаг 2: нажать "Done" и дождаться сохранения автошары папки.
    await page.submitAutoShareFolder();

    // Проверка 2.1: модальное окно закрывается.
    await page.checkElementCount(page.modal, 0, data.expected.modalClosed);

    // Проверка 2.2: в строке папки статус выключен ("OFF" на стенде).
    await page.checkText(
      page.getAutoShareStatus(page.caseFolderRow),
      data.autoShareOff,
      data.expected.folderOff,
    );

    // Проверка 2.3: статус подпапки внутри папки не изменился ("OFF").
    await page.openSubfolder(page.caseFolderRow);
    await page.checkText(
      page.getAutoShareStatus(page.getFolderRow(data.subfolderName)),
      data.autoShareOff,
      expectedResult,
    );
  }
}

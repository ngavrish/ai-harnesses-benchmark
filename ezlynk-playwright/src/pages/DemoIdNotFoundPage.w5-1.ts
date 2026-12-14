import { expect, test, type Locator, type Response } from '@playwright/test';
import { DEMO_ID_NOT_FOUND as data } from '../testdata/demoIdNotFound.w5.js';
import { isRunName } from '../testdata/runData.w5.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.w5-1.js';

type DemoIdNotFoundFixtures = Parameters<
  Parameters<typeof import('../testdata/demoIdNotFoundFixtures.w5-1.js').test>[2]
>[0];

type ListItem = { id: number; name: string };

type FolderListBody = {
  countTotal?: number;
  currentFolder?: ListItem | null;
  profiles?: ListItem[];
  folders?: ListItem[];
};

/** Вкладка раздела "ECU Profiles". */
type FolderTab = 'public' | 'draft';

/** Строка таблицы папки, прочитанная с экрана: test-id и имя из title ссылки. */
type ShownRow = { testId: string; name: string };

/** Итог прокрутки корня Cal ID до места, где по имени стоял бы demo-профиль. */
export type ListScan = { shown: number; passedName: boolean; reachedEnd: boolean };

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в регулярное выражение.
 */
function formatLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatLiteralPattern(text)}\\s*$`, flags);
}

/**
 * Demo ECU-профиль в "ECU EDITOR", вкладка "INFO" обычного ECU-профиля, страница-заглушка
 * несуществующей страницы, корневая папка Cal ID и тестовая подпапка в разделе "ECU Profiles".
 */
export class DemoIdNotFoundPage extends DemoBinaryRequiredPage {
  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит пункт открытого выпадающего меню по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  findMenuOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит открытое модальное окно создания или удаления папки.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку подвала модального окна по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  findModalButton(text: string): Locator {
    return this.modal
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  findFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит кнопку 3dot верхней панели открытой папки.
   * @returns Локатор иконки меню папки.
   */
  get folderTopBarMenuButton(): Locator {
    return this.page.locator(
      '.top-bar__context-menu app-ecu-profile-folder-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит последний элемент хлебных крошек — название открытой папки.
   * @returns Локатор названия папки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит окно DISCLAIMER demo-режима ECU Editor.
   * @returns Локатор окна.
   */
  get disclaimer(): Locator {
    return this.page.locator('.demo-disclaimer-container');
  }

  /**
   * Находит текст плейсхолдера несуществующей страницы.
   * @returns Локатор текста "Ooops, this page doesn't seem to exist".
   */
  get notFoundMessage(): Locator {
    return this.page.locator('.not-found-page-error p');
  }

  /**
   * Находит строки таблицы открытой папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице открытой папки по id из test-id строки.
   * @param id Id ECU-профиля.
   * @returns Локатор строки профиля.
   */
  findProfileRowById(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.profileRowIdPrefix}${id}"]`,
    );
  }

  /**
   * Находит заголовок столбца "Name" таблицы папки: клик меняет направление сортировки по имени.
   * @returns Локатор подписи заголовка.
   */
  get nameHeader(): Locator {
    return this.page
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: buildExactPattern(data.nameColumn) });
  }

  /**
   * Подключает ожидание GET списка корня Cal ID или его подпапки, который отправляет приложение.
   * @param listPath Путь API списка вкладки.
   * @param folderId Id подпапки; без него ожидается список корня.
   * @param sortDir Направление сортировки запроса; без него — любое.
   * @returns Ответ стенда со списком папки.
   */
  waitForFolderList(listPath: string, folderId?: number, sortDir?: string): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === listPath &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
          (sortDir === undefined || url.searchParams.get('sortDir') === sortDir) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    // Ошибка ожидания всплывёт в await вызывающего кода; здесь только не даём ей стать необработанной.
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает страницу папки PUBLIC и дожидается её списка и кнопки "+ New".
   * @param folderId Id подпапки; без него — корень Cal ID.
   * @returns Тело ответа со списком папки.
   */
  async openPublicFolder(folderId?: number): Promise<FolderListBody> {
    const path =
      folderId === undefined
        ? data.routes.publicRoot
        : `${data.routes.publicRoot}/folder/${folderId}`;
    const listed = this.waitForFolderList(data.api.publicList, folderId);
    await this.openRoute(path);
    const response = await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    // Кнопка "+ New" несколько секунд имеет нулевой размер, пока папка дорисовывается.
    await test.step(`Дождаться кнопки добавления [локатор=${this.newButton}]`, () =>
      this.newButton.waitFor({ state: 'visible', timeout: data.listTimeoutMs }));
    return (await response.json()) as FolderListBody;
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC или DRAFT и кликом по заголовку "Name" сортирует
   * таблицу по имени по убыванию: имена засеянных профилей начинаются с "A", поэтому место
   * "Demo ECU Profile" оказывается в первых порциях сразу за папками.
   * @param tab Вкладка раздела "ECU Profiles".
   * @returns Число записей корня из ответа стенда на сортировку.
   */
  async openRootSortedByNameDesc(tab: FolderTab): Promise<number> {
    const { route, listPath } = data.tabs[tab];
    const opened = this.waitForFolderList(listPath);
    await this.openRoute(route);
    let response = await test.step(`Дождаться списка папки [путь=${route}]`, () => opened);
    await this.waitFor(this.tableRows.first());
    // Приложение запоминает выбранную сортировку в сессии: повторный клик вернул бы порядок по возрастанию.
    // Первый клик по другому столбцу сортировки включает порядок по возрастанию, второй — по убыванию.
    for (let click = 1; click <= data.sortClicks && !this.isNameDesc(response); click += 1) {
      const sorted = this.waitForFolderList(listPath);
      await this.click(this.nameHeader);
      response =
        await test.step(`Дождаться списка после сортировки [путь=${route}, клик=${click}]`, () =>
          sorted);
    }
    if (!this.isNameDesc(response))
      throw new Error(`Корень ${route} не отсортирован по убыванию имени`);
    const body = (await response.json()) as FolderListBody;
    // Пока таблица не перерисована, в ней строки прежнего порядка: ждём первую строку нового ответа.
    const first = body.folders?.[0]
      ? `${data.folderRowIdPrefix}${body.folders[0].id}`
      : `${data.profileRowIdPrefix}${body.profiles?.[0]?.id}`;
    await this.waitFor(this.page.locator(`app-table-body app-table-body-row[test-id="${first}"]`));
    await this.checkUrl(this.page, /[?&]sortBy=name&sortDir=desc(&|$)/);
    return body.countTotal ?? 0;
  }

  /**
   * Проверяет, что приложение запросило список по имени по убыванию.
   * @param response Ответ стенда на запрос списка, отправленный приложением.
   * @returns true для сортировки sortBy=name, sortDir=desc.
   */
  isNameDesc(response: Response): boolean {
    const query = new URL(response.url()).searchParams;
    return query.get('sortBy') === 'name' && query.get('sortDir') === 'desc';
  }

  /**
   * Читает с экрана test-id и имена отрисованных строк таблицы.
   * @returns Строки таблицы в порядке показа.
   */
  async readShownRows(): Promise<ShownRow[]> {
    return test.step(`Прочитать строки таблицы [локатор=${this.tableRows}]`, () =>
      this.tableRows.evaluateAll((rows) =>
        rows.map((row) => ({
          testId: row.getAttribute('test-id') ?? '',
          name: row.querySelector('.profile-name-link')?.getAttribute('title') ?? '',
        })),
      ));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока
   * на экране не появится профиль с именем, которое по убыванию стоит после имени demo-профиля
   * (значит, место demo-профиля в порядке показано), или пока не показаны все записи папки.
   * @param listPath Путь API списка вкладки: из ответов на порции берётся число записей.
   * @param demoName Имя demo-профиля из ECU Editor.
   * @param total Число записей папки из первого ответа.
   * @returns Сколько строк показано, пройдено ли место имени и показан ли весь список.
   */
  async scrollPastName(listPath: string, demoName: string, total: number): Promise<ListScan> {
    const boundary = demoName.toLowerCase();
    let countTotal = total;
    /**
     * Запоминает число записей папки из ответа стенда на догрузку порции.
     * @param response Ответ страницы.
     */
    const collectTotal = (response: Response) => {
      if (new URL(response.url()).pathname !== listPath || !response.ok()) return;
      response.json().then(
        (body: FolderListBody) => {
          if (typeof body.countTotal === 'number') countTotal = body.countTotal;
        },
        () => undefined,
      );
    };
    this.page.on('response', collectTotal);
    try {
      const deadline = Date.now() + data.listScanTimeoutMs;
      for (;;) {
        const rows = await this.readShownRows();
        const passedName = rows.some(
          (row) =>
            row.testId.startsWith(data.profileRowIdPrefix) && row.name.toLowerCase() < boundary,
        );
        const reachedEnd = rows.length >= countTotal;
        if (passedName || reachedEnd) return { shown: rows.length, passedName, reachedEnd };
        if (Date.now() > deadline) return { shown: rows.length, passedName, reachedEnd };
        let grown = false;
        for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
          await test.step(`Прокрутить таблицу [строк=${rows.length}, попытка=${attempt}]`, async () => {
            await this.tableRows.last().hover();
            await this.page.mouse.wheel(0, data.lazyWheelPx);
          });
          grown = await expect(this.tableRows)
            .not.toHaveCount(rows.length, { timeout: data.listPortionTimeoutMs })
            .then(
              () => true,
              () => false,
            );
        }
        if (!grown) return { shown: rows.length, passedName, reachedEnd };
      }
    } finally {
      this.page.off('response', collectTotal);
    }
  }

  /**
   * Проверяет корень Cal ID вкладки: место demo-профиля в порядке по имени показано, а строки
   * с его id в таблице нет.
   * @param tab Вкладка раздела "ECU Profiles".
   * @param demoId Id demo-профиля из URL ECU Editor.
   * @param demoName Имя demo-профиля из ECU Editor.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkDemoAbsentInRoot(
    tab: FolderTab,
    demoId: number,
    demoName: string,
    expectedResult: string,
  ): Promise<void> {
    const total = await this.openRootSortedByNameDesc(tab);
    await this.checkText(this.lastBreadcrumb, buildExactPattern(data.calId));
    const scan = await this.scrollPastName(data.tabs[tab].listPath, demoName, total);
    await this.checkEqual(
      scan.passedName || scan.reachedEnd,
      true,
      `корень ${tab}: показано место имени "${demoName}" (строк ${scan.shown} из ${total})`,
    );
    await this.checkElementCount(this.findProfileRowById(demoId), 0, expectedResult);
  }

  /**
   * Создаёт в корне Cal ID на вкладке PUBLIC тестовую подпапку через "+ New" → "Create folder".
   * @returns Id созданной подпапки из test-id её строки.
   */
  async createCaseFolder(): Promise<number> {
    const name = data.folderName;
    await this.openPublicFolder();
    await this.click(this.newButton);
    await this.click(this.findMenuOption(data.createFolderOption));
    await this.fill(this.modal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`), name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder &&
        response.ok(),
    );
    await this.click(this.findModalButton(data.createButton));
    await created;
    await this.waitFor(this.modal, 'detached');
    const row = this.findFolderRow(name);
    await this.waitFor(row);
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const match = /^ecu_folder_id_(\d+)$/.exec(testId);
    if (!match?.[1]) throw new Error(`Строка папки ${name} без id: test-id=${testId}`);
    return Number(match[1]);
  }

  /**
   * Удаляет тестовую подпапку прогона со страницы папки через 3dot верхней панели → "Delete".
   * @param folderId Id подпапки, созданной в Preconditions.
   */
  async deleteCaseFolder(folderId: number): Promise<void> {
    const body = await this.openPublicFolder(folderId);
    const name = body.currentFolder?.name ?? '';
    // Удаляются только свои сущности: имя папки обязано нести метку текущего прогона.
    if (!isRunName(name)) throw new Error(`Папка ${folderId} "${name}" создана не этим прогоном`);
    await this.click(this.folderTopBarMenuButton);
    await this.click(this.findMenuOption(data.deleteOption));
    await this.waitFor(
      this.modal.locator('app-modal-title').filter({ hasText: data.deleteModalTitle }),
    );
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.findModalButton(data.deleteOption));
    await deleted;
  }

  /**
   * Создаёт demo ECU-профиль через 3dot строки Cal ID → "View demo" и открывает его в ECU Editor:
   * baseline-профиль стенда, конфигурация Default, "Open", затем "Accept" в окне DISCLAIMER.
   */
  async createDemoProfile(): Promise<void> {
    await this.openCalIdTable('public');
    await this.click(this.calIdMenuButton);
    await this.clickViewDemo();
    await this.waitForWizardLoaded();
    await this.clickNext();
    await this.click(this.findBinaryItem(data.baselineName));
    await this.checkClass(this.findBinaryItem(data.baselineName), /\bselected\b/);
    await this.clickNext();
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.configuration, 'i'),
    );
    const defaultConfig = this.wizardStep.locator('[test-id$="_default-config"]').first();
    await this.click(defaultConfig);
    await this.checkClass(defaultConfig, /\bcheck\b/);
    await this.clickNext();
    await this.checkText(this.wizardStepTitle, buildExactPattern(data.stepTitles.viewDemo, 'i'));
    const opened = this.page.waitForURL((url) => url.pathname.startsWith(data.routes.ecuEditor), {
      timeout: data.demoTimeoutMs,
    });
    opened.catch(() => undefined);
    await this.click(this.findWizardButton('Open'));
    await test.step(`Дождаться открытия ECU Editor [путь=${data.routes.ecuEditor}]`, () => opened);
    const accept = this.disclaimer.locator('button').filter({ hasText: data.acceptButton });
    await test.step(`Дождаться окна DISCLAIMER [локатор=${accept}]`, () =>
      accept.waitFor({ state: 'visible', timeout: data.demoTimeoutMs }));
    await this.click(accept);
    await this.waitFor(this.disclaimer, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor, если demo-профиль ещё открыт, переходом в таблицу Cal ID.
   */
  async closeEditor(): Promise<void> {
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.ecuEditor)) return;
    await this.openRoute(data.routes.calIdTable);
  }

  /**
   * Сценарий AA-900458-001: ID demo-профиля из URL ECU Editor, подстановка в URL вкладки "INFO"
   * обычного профиля, плейсхолдер несуществующей страницы, отсутствие demo в корне Cal ID и подпапке.
   * @param fixtures Подготовленная страница, id тестовой подпапки и текст ожидаемого результата.
   */
  static async checkDemoIdNotFound({
    demoIdNotFoundSession: { demoPage: page, folderId },
    expectedResult,
  }: DemoIdNotFoundFixtures): Promise<void> {
    const base = formatLiteralPattern(data.baseUrl);

    // Шаг 1: ID demo ECU-профиля из адресной строки.
    const editorUrl = page.page.url();
    const editorPattern = new RegExp(
      `^${base}${formatLiteralPattern(data.routes.ecuEditor)}(\\d+)\\?ecuProfileReturnUrl=[^&]+`,
    );
    await page.checkPattern(editorUrl, editorPattern, 'URL ECU Editor', data.expected.editorUrl);
    const demoId = Number(editorPattern.exec(editorUrl)?.[1]);
    // Имя demo-профиля показано в заголовке вкладки ECU Editor: "{имя} - ECU Editor".
    await page.checkTitle(page.page, data.editorTitlePattern);
    const demoName = data.editorTitlePattern.exec(await page.page.title())?.[1] ?? '';

    // Шаг 2: вкладка "INFO" обычного ECU-профиля того же Cal ID.
    await page.openRoute(`${data.routes.publicRoot}/profile/${data.regularProfileId}/info`);
    await page.checkTitle(
      page.page,
      new RegExp(`^${formatLiteralPattern(data.regularProfileName)} - `),
    );
    await page.checkUrl(
      page.page,
      new RegExp(
        `^${base}${formatLiteralPattern(`${data.routes.publicRoot}/profile/${data.regularProfileId}/info`)}$`,
      ),
      {},
      data.expected.infoUrl,
    );

    // Шаги 3–4: замена ID обычного профиля на ID demo-профиля в адресной строке и Enter.
    const infoUrl = page.page.url();
    const replacedUrl = infoUrl.replace(
      `/profile/${data.regularProfileId}/`,
      `/profile/${demoId}/`,
    );
    await page.checkPattern(
      replacedUrl,
      new RegExp(`/profile/${demoId}/info$`),
      'URL вкладки INFO с ID demo-профиля',
    );
    await page.openRoute(replacedUrl);
    await page.checkText(
      page.notFoundMessage,
      buildExactPattern(data.notFoundText),
      data.expected.notFound,
    );

    // Шаг 5: корневая папка Cal ID в разделе "ECU Profiles" на вкладках PUBLIC и DRAFT.
    await page.checkMinimum(demoName.length, 1, 'имя demo-профиля в заголовке ECU Editor');
    for (const tab of ['public', 'draft'] as const) {
      await page.checkDemoAbsentInRoot(tab, demoId, demoName, data.expected.rootAbsent);
    }

    // Шаг 6: тестовая подпапка Cal ID; она своя и небольшая, все её записи в первой порции.
    const folder = await page.openPublicFolder(folderId);
    await page.checkText(page.lastBreadcrumb, buildExactPattern(data.folderName));
    await page.checkElementCount(page.tableRows, folder.countTotal ?? 0);
    await page.checkElementCount(page.findProfileRowById(demoId), 0, data.expected.folderAbsent);
    await page.checkDeepEqual(
      (folder.profiles ?? []).map((profile) => profile.id).filter((id) => id === demoId),
      [],
      'профили с ID demo в ответе стенда на открытие подпапки',
      expectedResult,
    );
  }
}

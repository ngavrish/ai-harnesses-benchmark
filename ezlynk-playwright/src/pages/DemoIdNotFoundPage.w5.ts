import { test, type Locator, type Response } from '@playwright/test';
import { DEMO_ID_NOT_FOUND as data } from '../testdata/demoIdNotFound.js';
import { isRunName } from '../testdata/runData.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.w5.js';

type DemoIdNotFoundFixtures = Parameters<
  Parameters<typeof import('../testdata/demoIdNotFoundFixtures.w5.js').test>[2]
>[0];

type ListItem = { id: number; name: string };

type FolderListBody = {
  countTotal?: number;
  currentFolder?: ListItem | null;
  profiles?: ListItem[];
  folders?: ListItem[];
};

/** Содержимое папки Cal ID, прочитанное из API списка целиком (все страницы). */
export type FolderContent = { countTotal: number; profileIds: number[]; itemCount: number };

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
   * Подключает ожидание GET списка корня Cal ID или его подпапки.
   * @param listPath Путь API списка вкладки.
   * @param folderId Id подпапки; без него ожидается список корня.
   * @returns Ответ API со списком папки.
   */
  waitForFolderList(listPath: string, folderId?: number): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === listPath &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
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
   * Читает одну страницу API списка папки в куках сессии техника.
   * @param listPath Путь API списка вкладки.
   * @param skip Сколько элементов пропустить.
   * @param folderId Id подпапки; без него — корень Cal ID.
   * @returns Тело ответа страницы списка.
   */
  async readFolderPage(listPath: string, skip: number, folderId?: number): Promise<FolderListBody> {
    const url = new URL(listPath, data.baseUrl);
    url.search = new URLSearchParams({
      sortBy: 'name',
      sortDir: 'asc',
      skip: String(skip),
      take: String(data.listPageSize),
      owner: '3',
      source: '3',
      ...(folderId === undefined ? {} : { folderId: String(folderId) }),
    }).toString();
    const response = await this.page.request.get(url.href, { timeout: data.listTimeoutMs });
    if (!response.ok()) throw new Error(`GET ${url.pathname} вернул ${response.status()}`);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Читает содержимое папки PUBLIC или DRAFT из API списка целиком: страницы читаются параллельно.
   * @param listPath Путь API списка вкладки.
   * @param folderId Id подпапки; без него — корень Cal ID.
   * @returns Число элементов по countTotal, id профилей и число прочитанных элементов.
   */
  async readFolderContent(listPath: string, folderId?: number): Promise<FolderContent> {
    return test.step(`Прочитать список папки [путь=${listPath}, папка=${folderId ?? 'root'}]`, async () => {
      const first = await this.readFolderPage(listPath, 0, folderId);
      const countTotal = first.countTotal ?? 0;
      const skips: number[] = [];
      for (let skip = data.listPageSize; skip < countTotal; skip += data.listPageSize) {
        skips.push(skip);
      }
      const pages = [
        first,
        ...(await Promise.all(skips.map((skip) => this.readFolderPage(listPath, skip, folderId)))),
      ];
      // Параллельные прогоны добавляют элементы в корень между запросами: дочитываем до неполной страницы.
      for (
        let last = pages[pages.length - 1];
        (last?.profiles?.length ?? 0) + (last?.folders?.length ?? 0) === data.listPageSize;
        last = pages[pages.length - 1]
      ) {
        pages.push(await this.readFolderPage(listPath, pages.length * data.listPageSize, folderId));
      }
      const profiles = pages.flatMap((body) => body.profiles ?? []);
      const folders = pages.flatMap((body) => body.folders ?? []);
      return {
        countTotal,
        profileIds: profiles.map((profile) => profile.id),
        itemCount: profiles.length + folders.length,
      };
    });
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

    // Шаг 5: корневая папка Cal ID в разделе "ECU Profiles".
    await page.openPublicFolder();
    await page.checkText(page.lastBreadcrumb, buildExactPattern(data.calId));
    for (const listPath of [data.api.publicList, data.api.draftList]) {
      const root = await page.readFolderContent(listPath);
      // Чужие прогоны меняют корень между запросами страниц, поэтому сверяется нижняя граница.
      await page.checkMinimum(root.itemCount, 1, `прочитан список ${listPath}`);
      await page.checkDeepEqual(
        root.profileIds.filter((id) => id === demoId),
        [],
        `профили с ID demo в ${listPath}`,
        data.expected.rootAbsent,
      );
    }

    // Шаг 6: тестовая подпапка Cal ID.
    const folder = await page.openPublicFolder(folderId);
    await page.checkText(page.lastBreadcrumb, buildExactPattern(data.folderName));
    const content = await page.readFolderContent(data.api.publicList, folderId);
    await page.checkEqual(content.itemCount, content.countTotal, 'прочитан весь список подпапки');
    await page.checkDeepEqual(
      (folder.profiles ?? []).map((profile) => profile.id).filter((id) => id === demoId),
      [],
      'профили с ID demo на странице подпапки',
      data.expected.folderAbsent,
    );
    await page.checkDeepEqual(
      content.profileIds.filter((id) => id === demoId),
      [],
      'профили с ID demo в списке подпапки',
      expectedResult,
    );
  }
}

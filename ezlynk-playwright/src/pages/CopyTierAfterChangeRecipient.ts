import { test, type Locator, type Page } from '@playwright/test';
import { COPY_TIER_AFTER_CHANGE as data } from '../testdata/copyTierAfterChange.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.js';
import { WebPageObject } from './WebPageObject.js';

/** Ответ списка корневой папки Cal ID получателя. */
type RecipientList = { profiles?: { id: number; name: string }[] };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Проверяет, что страница в портале техника, а не на выборе портала или транзитной странице.
 * @param url Адрес страницы.
 * @returns true для /wp/ без onboarding.
 */
function isPortalUrl(url: URL): boolean {
  return url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding);
}

/**
 * Выбирает портал TECHNICIAN после входа. Стенд теряет ранний клик "Access now" и иногда зависает на
 * транзитной странице "/" со спиннером: на выборе портала клик повторяется, с транзитной страницы
 * открывается корневая папка Cal ID кейса (после принятого клика стенд пускает в портал).
 * @param page Страница сессии техника после входа.
 */
export async function selectTechnicianPortal(page: Page): Promise<void> {
  if (isPortalUrl(new URL(page.url()))) return;
  // Ссылки магазинов приложений появляются после загрузки пользователя: раньше клик теряется.
  const storeLink = page.locator('a[href*="play.google.com"]').first();
  await test.step(`Дождаться загрузки выбора портала [локатор=${storeLink}]`, () =>
    storeLink.waitFor({ timeout: data.slowResponseTimeoutMs }));
  const accessNow = page.getByText('Access now', { exact: true }).first();
  const target = new URL(data.routes.calIdRoot, data.recipientCredentials.baseUrl).href;
  await test.step(`Выбрать портал TECHNICIAN [кнопка=${'Access now'}]`, () =>
    expect(async () => {
      const { pathname } = new URL(page.url());
      if (pathname.startsWith(data.routes.onboarding))
        await accessNow.click({ timeout: data.portalAttemptMs });
      else if (!isPortalUrl(new URL(page.url())))
        await page.goto(target, { timeout: data.portalAttemptMs, waitUntil: 'commit' });
      await page.waitForURL(isPortalUrl, { timeout: data.portalAttemptMs, waitUntil: 'commit' });
    }).toPass({ timeout: data.portalTimeoutMs }));
}

/**
 * Дожидается шапки открытой вкладки ECU Editor. Под нагрузкой редактор иногда не догружается:
 * тогда вкладка перезагружается, и ожидание повторяется.
 * @param editor Вкладка ECU Editor.
 * @param header Кнопка с именем профиля в шапке редактора.
 * @param name Имя профиля для отчёта.
 */
export async function waitForEditorHeader(
  editor: Page,
  header: Locator,
  name: string,
): Promise<void> {
  let attempt = 0;
  await test.step(`Дождаться шапки ECU Editor [профиль=${name}]`, () =>
    expect(async () => {
      attempt += 1;
      if (attempt > 1)
        await editor.reload({ timeout: data.editorTimeoutMs / 2, waitUntil: 'domcontentloaded' });
      await header.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 2 });
    }).toPass({ timeout: data.editorTimeoutMs * 2 }));
}

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900689-002 в отдельной сессии браузера:
 * расшаренный профиль-оригинал, его копия "AA-900689 copy FA" (DRAFT) и ECU Editor копии.
 */
export class CopyTierAfterChangeRecipient extends WebPageObject {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор профиля-оригинала в списке получателя (у получателя своя запись со своим id). */
  private sharedId: number | undefined;

  /** Идентификатор копии кейса (из адреса редактора после "Create"). */
  private copyId: number | undefined;

  /** Вход техником B выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Выполняет действие получателя; при таймауте добавляет в ошибку название действия.
   * @param name Описание действия в отчёте.
   * @param operation Асинхронная операция.
   * @param delayBefore Нужно ли выдержать задержку перед действием.
   * @returns Результат операции.
   */
  protected override async performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    try {
      return await super.performAction(name, operation, delayBefore);
    } catch (error) {
      if (error instanceof MethodTimeoutError)
        throw new MethodTimeoutError(`${error.message}: ${name}`, { cause: error });
      throw error;
    }
  }

  /**
   * Находит строку профиля в таблице папки Cal ID получателя по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(id: number | undefined): Locator {
    if (id === undefined) throw new Error('Профиль кейса не найден у получателя в Preconditions');
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`).first();
  }

  /**
   * Возвращает открытую вкладку ECU Editor получателя.
   * @returns Страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor получателя не открыт');
    return this.editor;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor получателя.
   * @returns Локатор кнопки меню профиля.
   */
  get editorProfileName(): Locator {
    return this.editorPage.locator('.dropdown-toggle .ecu-profile-name');
  }

  /**
   * Находит окно "CREATE EDITABLE COPY" во вкладке редактора.
   * @returns Локатор окна.
   */
  get copyModal(): Locator {
    return this.editorPage.locator(data.copyModal.host);
  }

  /**
   * Находит поле "PROFILE NAME" окна копии.
   * @returns Локатор поля.
   */
  get copyNameField(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит заголовки всех узлов дерева мап ECU Editor получателя.
   * @returns Локатор заголовков узлов.
   */
  get treeNodeTitles(): Locator {
    return this.editorPage.locator(data.treeNodeTitles);
  }

  /**
   * Находит строки параметров открытой мапы.
   * @returns Локатор строк параметров.
   */
  get parameterRows(): Locator {
    return this.editorPage.locator('.parameter-table-row');
  }

  /**
   * Находит корень дерева мап по заголовку ("ECM MAPS" или "TCM MAPS").
   * @param root Заголовок корня.
   * @returns Локатор корня дерева.
   */
  findMapRoot(root: string): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(root) }),
    });
  }

  /**
   * Находит группу мап верхнего уровня корня дерева.
   * @param root Заголовок корня.
   * @returns Локатор контейнера мап корня.
   */
  findMapRootGroups(root: string): Locator {
    return this.findMapRoot(root).locator('[id$="_groups"]').first();
  }

  /**
   * Находит строку мапы верхнего уровня корня дерева по полному названию.
   * @param name Название мапы.
   * @param root Заголовок корня дерева.
   * @returns Локатор строки заголовка мапы (id вида main_menu_<id>_title).
   */
  getTreeMapTitle(name: string, root: string = data.mapRoot): Locator {
    return this.findMapRootGroups(root)
      .locator(':scope > .catalog')
      .filter({
        has: this.editorPage.locator(':scope > .menu-item-name .name-fullname', {
          hasText: formatExactText(name),
        }),
      })
      .locator(':scope > .menu-item-name');
  }

  /**
   * Находит пункт меню 3dot строки таблицы профилей.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  getRowMenuItem(name: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    // Под нагрузкой переход прерывается (ERR_ABORTED) или зависает: он повторяется.
    await test.step(`Открыть страницу стенда [путь=${path}]`, () =>
      expect(async () => {
        await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
          timeout: data.slowResponseTimeoutMs / 2,
          waitUntil: 'domcontentloaded',
        });
      }).toPass({ timeout: data.slowResponseTimeoutMs * 2 }));
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      // Полная загрузка стенда бывает дольше минуты: достаточно DOM и поля email.
      await this.page.goto(baseUrl, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await selectTechnicianPortal(this.page);
    this.loggedIn = true;
  }

  /**
   * Читает профили корня папки Cal ID получателя через API списка с параметрами UI.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<{ id: number; name: string }[]> {
    const path = `${data.api.listBase}${folder}/${data.calId}?${data.api.listQuery}`;
    let profiles: { id: number; name: string }[] = [];
    // Под нагрузкой стенд временно отвечает 5xx: запрос повторяется, пока не пройдёт тайм-аут.
    await test.step(`Прочитать список папки получателя [путь=${path}]`, () =>
      expect(async () => {
        const response = await this.page.request.get(
          new URL(path, data.recipientCredentials.baseUrl).href,
          { timeout: data.slowResponseTimeoutMs / 2 },
        );
        if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
        profiles = ((await response.json()) as RecipientList).profiles ?? [];
      }).toPass({ timeout: data.slowResponseTimeoutMs * 2 }));
    return profiles;
  }

  /**
   * Дожидается расшаренного профиля-оригинала в корне PUBLIC получателя и запоминает его id.
   */
  async findSharedProfile(): Promise<void> {
    let ids: number[] = [];
    await test.step(`Дождаться профиля кейса у получателя [профиль=${data.profileName}]`, () =>
      expect
        .poll(
          async () => {
            ids = (await this.readFolderProfiles('public'))
              .filter((item) => item.name === data.profileName)
              .map((item) => item.id);
            return ids.length;
          },
          { timeout: data.slowResponseTimeoutMs },
        )
        .toBe(1));
    this.sharedId = ids.at(0);
  }

  /**
   * Прокручивает таблицу папки Cal ID до строки профиля: таблица подгружает строки порциями при
   * прокрутке, а профили других прогонов могут вытеснить строку из первой порции.
   * @param row Строка профиля.
   */
  async scrollToRow(row: Locator): Promise<void> {
    // Общая прокрутка догружает порции списка и при обрыве порции открывает список заново.
    await this.scrollToListRow(row);
    await test.step(`Дождаться строки профиля [строка=${row}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      row.waitFor({ timeout: data.slowResponseTimeoutMs }));
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Открывает профиль строки в ECU Editor: меню 3dot строки → "Open in Editor" (новая вкладка).
   * @param row Строка профиля в таблице.
   * @param name Имя профиля для отчёта.
   */
  async openRowInEditor(row: Locator, name: string): Promise<void> {
    await this.closeEditor();
    await this.scrollToRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    try {
      await this.click(this.getRowMenuItem(data.menu.openInEditor));
    } catch (error) {
      // Под нагрузкой стенд обрабатывает клик дольше тайм-аута метода, но вкладка редактора
      // всё равно открывается: ошибка клика важна, только если вкладки так и не появилось.
      if (!(error instanceof MethodTimeoutError)) throw error;
      await opened.catch(() => {
        throw error;
      });
    }
    this.editor = await test.step(`Дождаться вкладки ECU Editor [профиль=${name}]`, () => opened);
  }

  /**
   * Создаёт копию кейса из открытого в ECU Editor профиля: кнопка имени профиля в шапке →
   * "Create editable copy" → поле "PROFILE NAME" → "Create"; редактор переходит на копию.
   */
  async createEditableCopy(): Promise<void> {
    const editor = this.editorPage;
    await waitForEditorHeader(editor, this.editorProfileName, data.profileName);
    await this.click(this.editorProfileName);
    await this.click(
      editor
        .locator('ul.dropdown-menu-header-right li')
        .filter({ hasText: formatExactText(data.menu.editableCopy) }),
    );
    await test.step(`Дождаться окна копии [окно=${data.copyModal.host}]`, () =>
      this.copyNameField.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.fill(this.copyNameField, data.copyName);
    const created = editor.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.editableCopy,
      { timeout: data.slowResponseTimeoutMs },
    );
    created.catch(() => undefined);
    await this.click(
      this.copyModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.copyModal.createButton) }),
    );
    const response = await test.step(`Дождаться HTTP-ответа [путь=${data.api.editableCopy}]`, () =>
      created);
    await this.checkEqual(response.ok(), true, 'создание копии принято стендом');
    const sourcePath = `${data.routes.editor}${this.sharedId}`;
    // Редактор сразу переходит на копию: id копии берётся из её адреса.
    await test.step(`Дождаться редактора копии [источник=${sourcePath}]`, () =>
      editor.waitForURL(
        (url) => url.pathname.startsWith(data.routes.editor) && url.pathname !== sourcePath,
        { timeout: data.editorTimeoutMs },
      ));
    const id = Number(new URL(editor.url()).pathname.slice(data.routes.editor.length));
    if (!Number.isInteger(id) || id <= 0)
      throw new Error(`Неожиданный адрес копии: ${editor.url()}`);
    this.copyId = id;
  }

  /**
   * Preconditions получателя: остатки прогона убраны, расшаренный профиль-оригинал найден,
   * стартовая страница — "ECU Profiles" (корень PUBLIC папки Cal ID с профилем-оригиналом).
   */
  async prepareSharedProfile(): Promise<void> {
    await this.deleteRunCopies();
    await this.findSharedProfile();
    await this.openRoute(data.routes.calIdRoot);
    await this.scrollToRow(this.getProfileRow(this.sharedId));
  }

  /**
   * Шаг 3: открывает расшаренный профиль-оригинал в ECU Editor и создаёт копию кейса
   * ("Create editable copy" → "PROFILE NAME" → "Create"), затем закрывает редактор.
   */
  async createCaseCopy(): Promise<void> {
    await this.openRowInEditor(this.getProfileRow(this.sharedId), data.profileName);
    await this.createEditableCopy();
    await this.closeEditor();
  }

  /**
   * Шаг 4: открывает копию кейса в ECU Editor из списка DRAFT (меню 3dot → "Open in Editor").
   */
  async openCopyInEditor(): Promise<void> {
    await this.openRoute(data.routes.draftRoot);
    await this.openRowInEditor(this.getProfileRow(this.copyId), data.copyName);
  }

  /**
   * Дожидается дерева мап ECU Editor: не меньше expected узлов и одинаковое число на двух опросах
   * подряд; затем читает id каталога всех узлов. Несовпадение с тиром покажет проверка шага.
   * @param expected Число узлов дерева по тиру владельца.
   * @returns Отсортированные id узлов дерева.
   */
  async readTreeNodeIds(expected: number): Promise<number[]> {
    const titles = this.treeNodeTitles;
    await test.step(`Дождаться дерева мап ECU Editor [профиль=${data.copyName}]`, () =>
      titles.first().waitFor({ state: 'attached', timeout: data.editorTimeoutMs }));
    await test.step(`Дождаться стабильного дерева ECU Editor [узлов_не_меньше=${expected}]`, () =>
      this.editorPage
        .waitForFunction(
          ({ selector, min }) => {
            const holder = window as unknown as { aa900689TreeCount?: number };
            const count = document.querySelectorAll(selector).length;
            const stable = count >= min && count === holder.aa900689TreeCount;
            holder.aa900689TreeCount = count;
            return stable;
          },
          { selector: data.treeNodeTitles, min: expected },
          { timeout: data.editorTimeoutMs, polling: data.treePollingMs },
        )
        .then(() => undefined)
        .catch(() => undefined));
    const ids = await test.step(`Прочитать узлы дерева мап [локатор=${data.treeNodeTitles}]`, () =>
      titles.evaluateAll((elements) => elements.map((element) => element.id)));
    return ids
      .map((id) => /^main_menu_(\d+)_title$/.exec(id)?.[1])
      .filter((id): id is string => id !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  /**
   * Раскрывает корень дерева мап, если его группа скрыта (повторный клик свернул бы корень).
   * @param root Заголовок корня дерева.
   */
  async expandMapRoot(root: string = data.mapRoot): Promise<void> {
    const groups = this.findMapRootGroups(root);
    await test.step(`Открыть узел дерева мап [узел=${root}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible()))
          await this.findMapRoot(root)
            .locator('.nav-menu-header-container')
            .first()
            .click({ timeout: data.editorTimeoutMs / 4 });
        await groups.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 4 });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает id каталога мапы верхнего уровня из id её строки в дереве.
   * @param name Название мапы.
   * @param root Заголовок корня дерева.
   * @returns Идентификатор каталога мапы.
   */
  async readTreeMapId(name: string, root: string): Promise<number> {
    const id = await this.getAttribute(this.getTreeMapTitle(name, root), 'id', { required: true });
    const match = /^main_menu_(\d+)_title$/.exec(id);
    if (!match) throw new Error(`Неожиданный id узла мапы: ${id}`);
    return Number(match[1]);
  }

  /**
   * Выбирает мапу в дереве и дожидается её строк параметров: адрес редактора получает mapId мапы.
   * Под нагрузкой стенд иногда не догружает данные выбранной мапы: тогда вкладка редактора
   * перезагружается по адресу с mapId, и мапа открывается заново.
   * @param name Название мапы.
   * @param mapId Идентификатор каталога мапы.
   * @param root Заголовок корня дерева.
   */
  async selectTreeMap(name: string, mapId: number, root: string = data.mapRoot): Promise<void> {
    const title = this.getTreeMapTitle(name, root);
    const header = this.findMapRoot(root).locator('.nav-menu-header-container').first();
    const opened = new RegExp(`[?&]mapId=${mapId}(?:&|$)`);
    let attempt = 0;
    await test.step(`Выбрать мапу в левой секции [мапа=${name}, mapId=${mapId}]`, () =>
      expect(async () => {
        attempt += 1;
        // Перезагрузка редактора сворачивает дерево: корень раскрывается заново.
        if (!opened.test(this.editorPage.url()) && !(await title.isVisible()))
          await header.click({ timeout: data.editorTimeoutMs / 4 });
        if (!opened.test(this.editorPage.url()))
          await title.click({ timeout: data.editorTimeoutMs / 4 });
        else if (attempt > 1)
          await this.editorPage.reload({
            timeout: data.editorTimeoutMs / 2,
            waitUntil: 'domcontentloaded',
          });
        await this.editorPage.waitForURL(opened, { timeout: data.editorTimeoutMs / 4 });
        await this.parameterRows
          .first()
          .waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 2 });
      }).toPass({ timeout: data.editorTimeoutMs * 2 }));
  }

  /**
   * Закрывает вкладку ECU Editor получателя без сохранения, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    this.editor = undefined;
    if (editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${data.copyName}]`, () => editor.close());
  }

  /**
   * Удаляет профиль из списка DRAFT получателя: 3dot строки → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deleteDraftProfile(id: number): Promise<void> {
    await this.openRoute(data.routes.draftRoot);
    const row = this.getProfileRow(id);
    await this.scrollToRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getRowMenuItem(data.menu.delete));
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      { timeout: data.slowResponseTimeoutMs },
    );
    deleted.catch(() => undefined);
    await this.click(
      this.page
        .locator('app-delete-ecu-item-modal app-button')
        .filter({ hasText: formatExactText(data.menu.delete) }),
    );
    const response = await test.step(`Дождаться HTTP-ответа [путь=${data.api.deleteItems}]`, () =>
      deleted);
    await this.checkEqual(response.ok(), true, 'удаление копии принято стендом');
  }

  /**
   * Удаляет копии кейса этого прогона из DRAFT получателя (по имени с меткой прогона).
   */
  async deleteRunCopies(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    const copies = (await this.readFolderProfiles('draft')).filter(
      (item) => item.name === data.copyName && isRunName(item.name),
    );
    for (const copy of copies) await this.deleteDraftProfile(copy.id);
    this.copyId = undefined;
  }
}

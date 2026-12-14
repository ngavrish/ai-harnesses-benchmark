import { test, type Locator, type Page } from '@playwright/test';
import { COPY_TIER_BEFORE_CHANGE as data } from '../testdata/copyTierBeforeChange.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.w5.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

/** Страница сессии техника с методом клика WebPageObject. */
type SessionPage = WebPageObject & { readonly page: Page };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Находит строку профиля в таблице папки Cal ID по имени профиля.
 * @param page Страница сессии техника.
 * @param name Имя профиля.
 * @returns Локатор строки профиля.
 */
export function findProfileRowByName(page: Page, name: string): Locator {
  return page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
    has: page.locator('.profile-name-link', { hasText: formatExactText(name) }),
  });
}

/**
 * Читает id профиля из атрибута test-id его строки ("ecu_profile_id_<id>").
 * @param row Строка профиля в таблице.
 * @returns Идентификатор профиля.
 */
export async function readRowProfileId(row: Locator): Promise<number> {
  const testId = await test.step(`Прочитать id профиля из строки [строка=${row}]`, () =>
    row.first().getAttribute('test-id'));
  const match = /^ecu_profile_id_(\d+)$/.exec(testId ?? '');
  if (!match) throw new Error(`Неожиданный test-id строки профиля: ${testId}`);
  return Number(match[1]);
}

/**
 * Догружает порции таблицы папки Cal ID прокруткой, как пользователь, пока строка не появится в DOM:
 * таблица отдаёт строки порциями, и профили других прогонов могут вытеснить строку из первой порции.
 * @param page Страница сессии техника.
 * @param row Строка профиля.
 * @returns true, если строка найдена.
 */
export async function scrollToListRow(page: Page, row: Locator): Promise<boolean> {
  const rows = page.locator('app-table-body-row');
  await test.step(`Дождаться строк таблицы [строка=${row}]`, () =>
    rows
      .first()
      .waitFor({ timeout: data.slowResponseTimeoutMs })
      .catch(() => undefined));
  return test.step(`Прокрутить таблицу до строки [строка=${row}]`, () =>
    expect(async () => {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      if (shown > 0) await rows.last().scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, data.listWheelPx);
      await row
        .or(rows.nth(shown))
        .first()
        .waitFor({ state: 'attached', timeout: data.listPortionTimeoutMs });
      if ((await row.count()) === 0) throw new Error(`Строки ещё нет [показано=${shown}]`);
    })
      .toPass({ timeout: data.slowResponseTimeoutMs })
      .then(
        () => true,
        () => false,
      ));
}

/**
 * Открывает корень папки Cal ID с сортировкой по имени по убыванию и догружает порции до строки;
 * если строки нет (порция оборвалась или шара ещё не дошла), папка открывается заново.
 * @param open Открытие пути стенда в сессии техника.
 * @param page Страница сессии техника.
 * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
 * @param row Строка профиля.
 */
export async function openFolderAtRow(
  open: (path: string) => Promise<void>,
  page: Page,
  folder: 'public' | 'draft',
  row: Locator,
): Promise<void> {
  const route = folder === 'public' ? data.routes.calIdRoot : data.routes.draftRoot;
  for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
    await open(`${route}?sortBy=name&sortDir=desc`);
    if (await scrollToListRow(page, row)) {
      await row.first().scrollIntoViewIfNeeded();
      return;
    }
  }
  throw new Error(`Строка профиля не найдена в ${folder.toUpperCase()} ${data.calId}: ${row}`);
}

/**
 * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на
 * вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
 * @param session Страница сессии владельца профиля.
 * @param id Идентификатор профиля, созданного этим прогоном.
 */
export async function deleteOwnProfileById(session: SessionPage, id: number): Promise<void> {
  const { page } = session;
  const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  for (const route of [data.routes.calIdRoot, data.routes.draftRoot]) {
    const path = `${route}/profile/${id}/info`;
    await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
      page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      }));
    const isFound = await test.step(`Дождаться меню профиля или "not found" [id=${id}]`, () =>
      Promise.race([
        menuButton.waitFor({ timeout: data.slowResponseTimeoutMs }).then(() => true),
        page
          .waitForURL(/\/wp\/notFound/, { timeout: data.slowResponseTimeoutMs })
          .then(() => false),
      ]).catch(() => false));
    if (!isFound) continue;
    await session.click(menuButton);
    await session.click(
      page.locator('app-context-menu-item').filter({ hasText: formatExactText(data.menu.delete) }),
    );
    const deleted = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      { timeout: data.slowResponseTimeoutMs },
    );
    deleted.catch(() => undefined);
    await session.click(
      page
        .locator('app-delete-ecu-item-modal app-button')
        .filter({ hasText: formatExactText(data.menu.delete) }),
    );
    const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
    if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
    return;
  }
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
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900689-001 в отдельной сессии браузера:
 * расшаренный профиль-оригинал, его копия "AA-900689 copy T3" (DRAFT) и ECU Editor копии.
 */
export class CopyTierBeforeChangeRecipient extends WebPageObject {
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
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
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
   * Находит корень дерева мап по заголовку ("ECM MAPS").
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(data.mapRoot) }),
    });
  }

  /**
   * Находит группу мап верхнего уровня корня дерева.
   * @returns Локатор контейнера мап корня.
   */
  get mapRootGroups(): Locator {
    return this.mapRoot.locator('[id$="_groups"]').first();
  }

  /**
   * Находит строку мапы верхнего уровня корня дерева по полному названию.
   * @param name Название мапы.
   * @returns Локатор строки заголовка мапы (id вида main_menu_<id>_title).
   */
  getTreeMapTitle(name: string): Locator {
    return this.mapRootGroups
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
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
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
   * Открывает профиль строки в ECU Editor: меню 3dot строки → "Open in Editor" (новая вкладка).
   * Строка уже показана: папку открывает openFolderAtRow.
   * @param row Строка профиля в таблице.
   * @param name Имя профиля для отчёта.
   */
  async openRowInEditor(row: Locator, name: string): Promise<void> {
    await this.closeEditor();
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
    await test.step(`Дождаться шапки ECU Editor [профиль=${data.profileName}]`, () =>
      this.editorProfileName.waitFor({ timeout: data.editorTimeoutMs }));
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
    // Id копии из ответа стенда на "Create": Cleanup удалит копию, даже если редактор не перейдёт на неё.
    const body = (await response.json().catch(() => ({}))) as { id?: unknown };
    if (typeof body.id === 'number') this.copyId = body.id;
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
   * Preconditions получателя: дожидается расшаренного профиля-оригинала в корне PUBLIC (строка таблицы,
   * найденная прокруткой) и запоминает его id из строки; стартовая страница — "ECU Profiles" (корень
   * PUBLIC папки Cal ID со строкой профиля-оригинала).
   */
  async prepareSharedProfile(): Promise<void> {
    const row = findProfileRowByName(this.page, data.profileName);
    await openFolderAtRow((path) => this.openRoute(path), this.page, 'public', row);
    this.sharedId = await readRowProfileId(row);
  }

  /**
   * Шаг 1: открывает расшаренный профиль-оригинал в ECU Editor и создаёт копию кейса
   * ("Create editable copy" → "PROFILE NAME" → "Create"), затем закрывает редактор.
   */
  async createCaseCopy(): Promise<void> {
    const row = this.getProfileRow(this.sharedId);
    // Стартовая страница со строкой оригинала уже открыта; если строку вытеснила перерисовка — заново.
    if ((await row.count()) === 0)
      await openFolderAtRow((path) => this.openRoute(path), this.page, 'public', row);
    await this.openRowInEditor(row, data.profileName);
    await this.createEditableCopy();
    await this.closeEditor();
  }

  /**
   * Шаг 4: открывает копию кейса в ECU Editor из списка DRAFT (меню 3dot → "Open in Editor").
   */
  async openCopyInEditor(): Promise<void> {
    const row = this.getProfileRow(this.copyId);
    await openFolderAtRow((path) => this.openRoute(path), this.page, 'draft', row);
    await this.openRowInEditor(row, data.copyName);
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
   */
  async expandMapRoot(): Promise<void> {
    const groups = this.mapRootGroups;
    await test.step(`Открыть узел дерева мап [узел=${data.mapRoot}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible()))
          await this.mapRoot
            .locator('.nav-menu-header-container')
            .first()
            .click({ timeout: data.editorTimeoutMs / 4 });
        await groups.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 4 });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу в дереве и дожидается её строк параметров: адрес редактора получает mapId мапы.
   * Под нагрузкой стенд иногда не догружает данные выбранной мапы: тогда вкладка редактора
   * перезагружается по адресу с mapId, и мапа открывается заново.
   * @param name Название мапы.
   * @param mapId Идентификатор каталога мапы.
   */
  async selectTreeMap(name: string, mapId: number): Promise<void> {
    const title = this.getTreeMapTitle(name);
    const opened = new RegExp(`[?&]mapId=${mapId}(?:&|$)`);
    let attempt = 0;
    await test.step(`Выбрать мапу в левой секции [мапа=${name}, mapId=${mapId}]`, () =>
      expect(async () => {
        attempt += 1;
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
   * Cleanup получателя: удаляет копию кейса, созданную этим прогоном, по её id через вкладку INFO.
   */
  async deleteOwnCopy(): Promise<void> {
    const id = this.copyId;
    if (id === undefined || !this.loggedIn || this.page.isClosed()) return;
    await deleteOwnProfileById(this, id);
    this.copyId = undefined;
  }
}

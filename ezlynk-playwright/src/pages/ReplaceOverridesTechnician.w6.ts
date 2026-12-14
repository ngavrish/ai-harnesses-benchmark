import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  type CaseAccount,
  ADMIN_REPLACE_OVERRIDES_MAPS as data,
  readEnv,
} from '../testdata/adminReplaceOverridesMaps.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

/** Конфигурация ECM профиля в ответе GET /api/ECUProfile/<id>, который запрашивает приложение. */
export type ProfileBody = { ecmConfigFile?: { id: number; name: string } | null };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник кейса AA-901193-001 в своей сессии браузера: вход по учётной записи из окружения, списки Cal ID,
 * данные профиля, ECU Editor с окном репарса и набором мап левого дерева.
 */
export class ReplaceOverridesTechnician extends WebPageObject {
  /** Вкладка ECU Editor, открытая последней. */
  private editor: Page | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  signedIn = false;

  /**
   * Связывает техника с браузерной страницей его сессии.
   * @param page Браузерная страница сессии техника.
   * @param account Учётная запись техника (переменные окружения).
   */
  constructor(
    readonly page: Page,
    readonly account: CaseAccount,
  ) {
    super();
  }

  /**
   * Возвращает адрес стенда из окружения.
   * @returns Значение WEB_BASE_URL.
   */
  get baseUrl(): string {
    return readEnv('WEB_BASE_URL');
  }

  /**
   * Возвращает открытую вкладку ECU Editor.
   * @returns Страница ECU Editor.
   */
  get knownEditor(): Page {
    if (!this.editor) throw new Error(`ECU Editor техника ${this.account.name} не открыт`);
    return this.editor;
  }

  /**
   * Находит видимый блок итога репарса: успех или ошибка.
   * @returns Локатор блока итога.
   */
  get reparseResult(): Locator {
    return this.knownEditor.locator(
      `${data.selectors.reparseSuccess}:visible, ${data.selectors.reparseFailed}:visible`,
    );
  }

  /**
   * Находит видимый заголовок окна репарса.
   * @returns Локатор заголовка.
   */
  get reparseHeader(): Locator {
    return this.knownEditor.locator(`${data.selectors.reparseHeader}:visible`);
  }

  /**
   * Находит видимый блок ошибки репарса ("ECU Profile update failed").
   * @returns Локатор блока ошибки.
   */
  get reparseFailure(): Locator {
    return this.knownEditor.locator(`${data.selectors.reparseFailed}:visible`);
  }

  /**
   * Находит кнопку "Let's go!" видимого окна успешного репарса.
   * @returns Локатор кнопки.
   */
  get letsGoButton(): Locator {
    return this.knownEditor.locator(`${data.selectors.reparseSuccess}:visible button`);
  }

  /**
   * Находит заголовки пунктов левого дерева ECU Editor.
   * @returns Локатор заголовков.
   */
  get mapTitles(): Locator {
    return this.knownEditor.locator(data.selectors.mapTitles);
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}, техник=${this.account.name}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, { timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Ставит ожидание HTTP-ответа заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(
    method: string,
    path: string,
    timeout: number = data.loadTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Выполняет вход техника и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { emailVar, passwordVar } = this.account;
    await test.step(`Открыть форму входа [учётная_запись=${emailVar}]`, async () => {
      await this.page.goto(this.baseUrl, { timeout: data.loadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), readEnv(emailVar), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), readEnv(passwordVar), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loadTimeoutMs });
    });
    this.signedIn = true;
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Находит отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице папки по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строки.
   */
  getProfileRow(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит поле "ECM configuration" блока "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор имени конфигурации в поле.
   */
  get ecmConfigurationName(): Locator {
    return this.page
      .locator('app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: data.texts.configPanel }) })
      .locator('app-panel-body > app-pair-group > app-pair')
      .filter({
        has: this.page.locator(':scope > app-pair-key > span', { hasText: data.texts.ecmField }),
      })
      .locator('.truncated-text-inner');
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком, как пользователь, пока строка не появится
   * в DOM или пока не показаны все записи папки.
   * @param row Строка списка или элемент внутри неё.
   * @param readTotal Число записей папки из ответа порции, который запросило приложение.
   */
  async scrollToListRow(row: Locator, readTotal: () => number | undefined): Promise<void> {
    const rows = this.tableRows;
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC или DRAFT с сортировкой по имени по убыванию и догружает
   * порции до строки профиля; если строки нет (оборванная порция), открывает папку заново.
   * @param folder Вкладка раздела ECU Profiles.
   * @param row Строка профиля.
   * @returns true, если строка отрисована.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<boolean> {
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${data.routes.buildRoot(folder, data.calId)}${data.folderSortQuery}`);
        await this.waitFor(this.page.locator('app-ecu-profiles-add-button'));
        await this.scrollToListRow(link, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await link.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Находит id профиля по имени в корне Cal ID: строка ищется прокруткой списка, id — из её test-id.
   * @param folder Вкладка раздела ECU Profiles.
   * @param name Имя профиля.
   * @returns Идентификатор профиля либо undefined.
   */
  async findProfileId(folder: 'public' | 'draft', name: string): Promise<number | undefined> {
    const row = this.getProfileRow(name);
    if (!(await this.openFolderAtRow(folder, row))) return undefined;
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const match = /^ecu_profile_id_(\d+)$/.exec(testId);
    if (!match) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return Number(match[1]);
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля и читает его ECM-конфигурацию: имя — с экрана,
   * данные — из ответа, который приложение запрашивает при открытии вкладки.
   * Если тело ответа не прочиталось вовремя, вкладка открывается заново.
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   * @param withBody Нужны ли данные из ответа приложения (иначе читается только экран).
   * @returns Данные профиля из ответа приложения и имя ECM-конфигурации на экране.
   */
  async readProfileConfiguration(
    folder: 'public' | 'draft',
    id: number,
    withBody = true,
  ): Promise<{ body: ProfileBody; shownName: string }> {
    const route = data.routes.buildProfileTab(folder, data.calId, id, 'files');
    const field = this.ecmConfigurationName;
    for (let attempt = 1; attempt <= data.profileLoadAttempts; attempt += 1) {
      const loaded = this.startApiWait('GET', data.api.buildProfile(id));
      await this.openRoute(route);
      const response = await loaded();
      if (!response.ok()) throw new Error(`Загрузка профиля ${id}: HTTP ${response.status()}`);
      const body = withBody ? await this.readResponseBody(response) : {};
      if (!body) continue;
      await this.waitFor(field);
      const shownName =
        await test.step(`Прочитать ECM-конфигурацию профиля [локатор=${field}]`, async () =>
          (await field.innerText({ timeout: data.loadTimeoutMs })).trim());
      return { body, shownName };
    }
    throw new Error(`Данные профиля ${id} не прочитаны с вкладки ${route}`);
  }

  /**
   * Читает тело ответа, который получило приложение, с ограничением по времени.
   * @param response Ответ GET профиля.
   * @returns Данные профиля либо undefined, если тело не прочиталось вовремя.
   */
  async readResponseBody(response: Response): Promise<ProfileBody | undefined> {
    return test.step(`Прочитать ответ приложения [путь=${new URL(response.url()).pathname}]`, async () => {
      let timer: NodeJS.Timeout | undefined;
      const expired = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), data.responseBodyTimeoutMs);
      });
      try {
        const parsed = response.json().then(
          (body) => body as ProfileBody,
          () => undefined,
        );
        return await Promise.race([parsed, expired]);
      } finally {
        clearTimeout(timer);
      }
    });
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      await this.openRoute(data.routes.buildProfileTab(folder, data.calId, id, 'info'));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.loadTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.loadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactText(data.menu.delete) }),
      );
      const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.slowApiTimeoutMs);
      await this.click(
        this.page
          .locator(`${data.selectors.deleteModal} app-button`)
          .filter({ hasText: formatExactText(data.buttons.delete) }),
      );
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Открывает профиль в ECU Editor в новой вкладке сессии техника.
   * @param id Идентификатор профиля.
   */
  async openEditor(id: number): Promise<void> {
    await this.closeEditor();
    const route = data.routes.buildEditor(id);
    this.editor =
      await test.step(`Открыть ECU Editor [путь=${route}, техник=${this.account.name}]`, async () => {
        const editor = await this.page.context().newPage();
        await editor.goto(new URL(route, this.baseUrl).href, { timeout: data.loadTimeoutMs });
        return editor;
      });
  }

  /**
   * Дожидается итога репарса в открытом ECU Editor (успех или ошибка).
   * @param id Идентификатор профиля (для отчёта).
   */
  async waitForReparse(id: number): Promise<void> {
    await test.step(`Дождаться итога репарса [профиль=${id}, техник=${this.account.name}]`, async () => {
      await this.reparseResult.first().waitFor({ timeout: data.reparseTimeoutMs });
    });
  }

  /**
   * Закрывает окно успешного репарса кнопкой "Let's go!" и дожидается дерева мап.
   */
  async closeReparseModal(): Promise<void> {
    await this.click(this.letsGoButton);
    await this.waitFor(this.letsGoButton, 'hidden');
    await test.step(`Дождаться дерева мап [техник=${this.account.name}]`, async () => {
      await this.mapTitles.first().waitFor({ state: 'attached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Дожидается дерева мап ECU Editor без окна репарса (профиль ещё не затронут заменой).
   */
  async waitForMapTree(): Promise<void> {
    await test.step(`Дождаться дерева мап [техник=${this.account.name}]`, async () => {
      await this.mapTitles.first().waitFor({ state: 'attached', timeout: data.reparseTimeoutMs });
    });
    await this.checkElementCount(this.reparseResult, 0);
  }

  /**
   * Читает набор имён мап левого дерева ECU Editor: конечные пункты без вложенных групп, без повторов.
   * @returns Отсортированные имена мап.
   */
  async readMapNames(): Promise<string[]> {
    const titles = this.mapTitles;
    return test.step(`Прочитать мапы левого дерева редактора [локатор=${titles}]`, async () => {
      const names = await titles.evaluateAll((elements) =>
        elements
          .filter((element) => {
            const id = /^main_menu_(\d+)_title$/.exec(element.id)?.[1];
            return !!id && !document.getElementById(`main_menu_${id}_groups`);
          })
          .map((element) => element.querySelector('.name-fullname')?.textContent ?? ''),
      );
      return [...new Set(names)].sort();
    });
  }

  /**
   * Снимает набор мап профиля до замены: открывает ECU Editor, ждёт дерево, читает мапы, закрывает вкладку.
   * @param id Идентификатор профиля.
   * @returns Отсортированные имена мап.
   */
  async readMapsBeforeReplacement(id: number): Promise<string[]> {
    await this.openEditor(id);
    await this.waitForMapTree();
    const names = await this.readMapNames();
    await this.closeEditor();
    return names;
  }

  /**
   * Закрывает вкладку ECU Editor, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    this.editor = undefined;
    await test.step(`Закрыть вкладку ECU Editor [техник=${this.account.name}]`, () =>
      editor.close());
  }
}

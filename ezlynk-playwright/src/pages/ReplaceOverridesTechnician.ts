import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  type CaseAccount,
  ADMIN_REPLACE_OVERRIDES_MAPS as data,
  readEnv,
} from '../testdata/adminReplaceOverridesMaps.js';
import { WebPageObject } from './WebPageObject.js';

/** Тело списка корня Cal ID. */
export type FolderListBody = { profiles?: Array<{ id: number; name: string }> };

/** Конфигурация ECM профиля в ответе GET /api/ECUProfile/<id>. */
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
   * Читает полный список корня Cal ID через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles.
   * @param calId Cal ID.
   * @returns Тело ответа списка.
   */
  async readList(folder: 'public' | 'draft', calId: string): Promise<FolderListBody> {
    const path = data.api.buildList(folder, calId);
    return test.step(`Прочитать список корня Cal ID [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.baseUrl).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Список папки: HTTP ${response.status()}`);
      return (await response.json()) as FolderListBody;
    });
  }

  /**
   * Находит id профиля по имени в корне Cal ID.
   * @param folder Вкладка раздела ECU Profiles.
   * @param name Имя профиля.
   * @returns Идентификатор профиля либо undefined.
   */
  async findProfileId(folder: 'public' | 'draft', name: string): Promise<number | undefined> {
    const { profiles = [] } = await this.readList(folder, data.calId);
    return profiles.find((profile) => profile.name === name)?.id;
  }

  /**
   * Читает данные профиля через API стенда.
   * @param id Идентификатор профиля.
   * @returns Тело ответа профиля.
   */
  async readProfile(id: number): Promise<ProfileBody> {
    const path = data.api.buildProfile(id);
    return test.step(`Прочитать профиль [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.baseUrl).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Профиль: HTTP ${response.status()}`);
      return (await response.json()) as ProfileBody;
    });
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

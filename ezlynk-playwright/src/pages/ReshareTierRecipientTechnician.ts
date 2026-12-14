import { test, type Locator, type Page } from '@playwright/test';
import { RESHARE_TIER_CHANGE as data } from '../testdata/reshareTierChange.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.js';
import { WebPageObject } from './WebPageObject.js';

/** Ответ списка корневой папки Cal ID получателя. */
type RecipientList = { profiles?: { id: number; name: string }[] };

/** Имя профиля, созданного прогоном другого кейса benchmark на общем стенде. */
const OTHER_CASE_PROFILE = /^AA-\d{6}\b/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Дожидается, пока левое дерево ECU Editor дорисуется: не меньше minCount пунктов и одинаковое
 * их число на двух соседних опросах. Если дерево так и не стабилизировалось, чтение продолжается —
 * расхождение покажет проверка шага.
 * @param editor Вкладка ECU Editor.
 * @param minCount Минимальное число пунктов дерева (0 — без нижней границы).
 */
export async function waitForStableTree(editor: Page, minCount: number): Promise<void> {
  await test.step(`Дождаться стабильного дерева ECU Editor [пунктов_не_меньше=${minCount}]`, () =>
    editor
      .waitForFunction(
        (min) => {
          const holder = window as unknown as { aa900490TreeCount?: number };
          const count = document.querySelectorAll('[id^="main_menu_"][id$="_title"]').length;
          const stable = count > 0 && count >= min && count === holder.aa900490TreeCount;
          holder.aa900490TreeCount = count;
          return stable;
        },
        minCount,
        { timeout: data.pageLoadTimeoutMs, polling: data.treePollingMs },
      )
      .then(() => undefined)
      .catch(() => undefined));
}

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900490-001 в отдельной сессии браузера:
 * корневая папка Cal ID F_SUPERDUTY_1112_67LCA, остаток uses профиля и его ECU Editor.
 */
export class ReshareTierRecipientTechnician extends WebPageObject {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Адрес своего техника B кейса; задаётся при входе. */
  email = '';

  /** Количество профилей корневой папки Cal ID получателя, записанное в Preconditions. */
  rootProfileCount: number | undefined;

  /** Имена профилей корневой папки Cal ID получателя, записанные в Preconditions. */
  private rootProfileNames = new Set<string>();

  /** Идентификатор исходного профиля в списке получателя. */
  private profileId: number | undefined;

  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Выполняет действие получателя; при таймауте добавляет в ошибку название действия и локатор.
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
   * Находит строку исходного профиля в таблице корневой папки Cal ID получателя.
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    if (this.profileId === undefined)
      throw new Error('Профиль получателя не найден в Preconditions');
    return this.page
      .locator(`app-table-body-row[test-id="ecu_profile_id_${this.profileId}"]`)
      .first();
  }

  /**
   * Находит текст "Uses left: N" в столбце "Owner" строки исходного профиля.
   * @returns Локатор остатка uses.
   */
  get profileUsesLeft(): Locator {
    return this.profileRow.locator('app-ecu-profile-owner .uses-left');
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
   * Находит заголовки пунктов левого дерева ECU Editor получателя (id вида main_menu_<id>_title).
   * @returns Локатор заголовков дерева мап.
   */
  get editorTreeTitles(): Locator {
    return this.editorPage.locator('[id^="main_menu_"][id$="_title"]');
  }

  /**
   * Находит плейсхолдер Basic access вместо списка мап ECU Editor получателя.
   * @returns Локатор текста плейсхолдера.
   */
  get editorPlaceholder(): Locator {
    // Плейсхолдеров панели несколько (избранное и т. п.): нужен видимый текст Basic access.
    return this.editorPage
      .locator('.menu-favorites-panel-placeholder span:visible')
      .filter({ hasText: data.placeholderMarker });
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет вход своим техником B кейса (пароль TEST_PASSWORD) и выбирает портал TECHNICIAN.
   * @param email Адрес зарегистрированного техника B.
   */
  async logIn(email: string): Promise<void> {
    const { baseUrl } = data.recipientCredentials;
    const password = data.readEnv('TEST_PASSWORD');
    this.email = email;
    await test.step(`Открыть форму входа [учётная_запись=${email}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Читает профили корневой папки Cal ID получателя через API списка с параметрами UI.
   * @returns Профили корневой папки Cal ID.
   */
  async readRootProfiles(): Promise<{ id: number; name: string }[]> {
    const path = `${data.api.list}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as RecipientList).profiles ?? [];
    });
  }

  /**
   * Читает количество профилей в корневой папке Cal ID получателя.
   * @returns Количество профилей.
   */
  async readRootProfileCount(): Promise<number> {
    // Считаются профили с именами из Preconditions: профили прогонов других кейсов появляются у общего
    // техника B параллельно, а дубликат исходного профиля носил бы его имя и увеличил бы счёт.
    return (await this.readRootProfiles()).filter((item) => this.rootProfileNames.has(item.name))
      .length;
  }

  /**
   * Читает, сколько профилей с именем исходного профиля в корневой папке Cal ID получателя.
   * @returns Количество профилей "AAT-REAL ECMTCM public".
   */
  async readNamedProfileCount(): Promise<number> {
    return (await this.readRootProfiles()).filter((item) => item.name === data.profileName).length;
  }

  /**
   * Открывает корневую папку Cal ID получателя и дожидается строки исходного профиля.
   */
  async openCalIdRoot(): Promise<void> {
    await this.openRoute(data.routes.calIdRoot);
    await test.step(`Дождаться строки профиля получателя [профиль=${data.profileName}]`, () =>
      this.profileRow.first().waitFor({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Preconditions получателя: находит исходный профиль в списке, записывает количество профилей
   * корневой папки Cal ID и открывает её как стартовую страницу.
   */
  async prepareRootFolder(): Promise<void> {
    const profiles = await this.readRootProfiles();
    // У получателя своя копия профиля со своим id: ищем по имени, она должна быть одна.
    const named = profiles.filter((item) => item.name === data.profileName);
    const profile = named.at(0);
    if (!profile || named.length !== 1)
      throw new Error(`У получателя ${named.length} профилей "${data.profileName}", ожидался 1`);
    this.profileId = profile.id;
    // Профили прогонов других кейсов (имя "AA-NNNNNN …" с меткой варианта) в счёт не входят.
    const own = profiles.filter((item) => !OTHER_CASE_PROFILE.test(item.name));
    this.rootProfileNames = new Set(own.map((item) => item.name));
    this.rootProfileCount = own.length;
    await this.openCalIdRoot();
  }

  /**
   * Читает текст "Uses left: N" строки исходного профиля в корневой папке Cal ID.
   * @returns Текст остатка uses.
   */
  async readUsesLeft(): Promise<string> {
    const locator = this.profileUsesLeft.first();
    return test.step(`Прочитать остаток uses получателя [профиль=${data.profileName}]`, async () => {
      await locator.waitFor({ timeout: data.pageLoadTimeoutMs });
      return (await locator.innerText()).trim();
    });
  }

  /**
   * Открывает исходный профиль в ECU Editor: меню 3dot строки профиля → "Open in Editor" (новая вкладка).
   */
  async openProfileInEditor(): Promise<void> {
    await this.closeEditor();
    const row = this.profileRow.first();
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.pageLoadTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: buildExactText(data.menu.openInEditor) }),
    );
    this.editor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
  }

  /**
   * Дожидается плейсхолдера Basic access в ECU Editor: редактор грузится дольше обычного ожидания.
   */
  async waitForPlaceholder(): Promise<void> {
    const placeholder = this.editorPlaceholder.first();
    await test.step(`Дождаться плейсхолдера ECU Editor [локатор=${placeholder}]`, () =>
      placeholder.waitFor({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Дожидается левого дерева ECU Editor и читает идентификаторы всех его пунктов.
   * @param expectedCount Число пунктов дерева у владельца: дерево может дорисовываться частями,
   * поэтому чтение ждёт до этого числа пунктов (несовпадение потом покажет проверка).
   * @returns Отсортированные id вида main_menu_<id>_title.
   */
  async readEditorTreeIds(expectedCount: number): Promise<string[]> {
    const titles = this.editorTreeTitles;
    await test.step(`Дождаться дерева мап ECU Editor [профиль=${data.profileName}]`, () =>
      titles.first().waitFor({ state: 'attached', timeout: data.pageLoadTimeoutMs }));
    await waitForStableTree(this.editorPage, expectedCount);
    return test.step(`Прочитать пункты дерева ECU Editor [локатор=${titles}]`, async () =>
      (await titles.evaluateAll((elements) => elements.map((element) => element.id))).sort());
  }

  /**
   * Закрывает вкладку ECU Editor получателя, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    this.editor = undefined;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${data.profileName}]`, () =>
      editor.close());
  }
}

import { test, type Locator, type Page } from '@playwright/test';
import { SHARED_CUSTOM_TIER_MAPS as data } from '../testdata/sharedCustomTierMaps.js';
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
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900686-001 в отдельной сессии браузера:
 * корневая папка Cal ID F_SUPERDUTY_1112_67LCA, расшаренный профиль кейса и его ECU Editor.
 */
export class SharedCustomTierMapsRecipient extends WebPageObject {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор профиля кейса в списке получателя (у получателя своя запись со своим id). */
  private profileId: number | undefined;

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
   * Находит строку профиля кейса в таблице корневой папки Cal ID получателя.
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    if (this.profileId === undefined)
      throw new Error('Профиль кейса не найден у получателя в Preconditions');
    return this.page
      .locator(`app-table-body-row[test-id="ecu_profile_id_${this.profileId}"]`)
      .first();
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
  }

  /**
   * Читает id профиля кейса в корневой папке Cal ID получателя через API списка с параметрами UI.
   * @returns Идентификаторы профилей с именем профиля кейса.
   */
  async readCaseProfileIds(): Promise<number[]> {
    const path = `${data.api.list}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const { profiles = [] } = (await response.json()) as RecipientList;
      return profiles.filter((item) => item.name === data.profileName).map((item) => item.id);
    });
  }

  /**
   * Preconditions получателя: находит расшаренный профиль кейса по имени и открывает корневую папку
   * Cal ID ("ECU Profiles") как стартовую страницу.
   */
  async prepareSharedProfile(): Promise<void> {
    let ids: number[] = [];
    await test.step(`Дождаться профиля кейса у получателя [профиль=${data.profileName}]`, () =>
      expect
        .poll(
          async () => {
            ids = await this.readCaseProfileIds();
            return ids.length;
          },
          { timeout: data.slowResponseTimeoutMs },
        )
        .toBe(1));
    this.profileId = ids.at(0);
    await this.openRoute(data.routes.calIdRoot);
    await this.scrollToProfileRow();
  }

  /**
   * Прокручивает таблицу корневой папки Cal ID до строки профиля кейса: таблица подгружает строки
   * порциями при прокрутке, а профили прогонов других кейсов могут вытеснить строку из первой порции.
   */
  async scrollToProfileRow(): Promise<void> {
    const rows = this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]');
    await test.step(`Дождаться строк таблицы получателя [путь=${data.routes.calIdRoot}]`, () =>
      rows.first().waitFor({ timeout: data.slowResponseTimeoutMs }));
    await test.step(`Прокрутить таблицу до строки профиля [профиль=${data.profileName}]`, () =>
      expect(async () => {
        if (!(await this.profileRow.isVisible())) await rows.last().scrollIntoViewIfNeeded();
        await this.profileRow.waitFor({ timeout: data.loginTimeoutMs / 6 });
      }).toPass({ timeout: data.slowResponseTimeoutMs }));
    await this.profileRow.scrollIntoViewIfNeeded();
  }

  /**
   * Открывает профиль кейса в ECU Editor: меню 3dot строки профиля → "Open in Editor" (новая вкладка).
   */
  async openProfileInEditor(): Promise<void> {
    await this.closeEditor();
    const row = this.profileRow;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: formatExactText(data.menu.openInEditor) }),
    );
    this.editor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
  }

  /**
   * Дожидается дерева мап ECU Editor: не меньше expected узлов и одинаковое число на двух опросах
   * подряд; затем читает id каталога всех узлов. Несовпадение с тиром покажет проверка шага.
   * @param expected Число узлов дерева по тиру владельца.
   * @returns Отсортированные id узлов дерева.
   */
  async readTreeNodeIds(expected: number): Promise<number[]> {
    const titles = this.treeNodeTitles;
    await test.step(`Дождаться дерева мап ECU Editor [профиль=${data.profileName}]`, () =>
      titles.first().waitFor({ state: 'attached', timeout: data.editorTimeoutMs }));
    await test.step(`Дождаться стабильного дерева ECU Editor [узлов_не_меньше=${expected}]`, () =>
      this.editorPage
        .waitForFunction(
          ({ selector, min }) => {
            const holder = window as unknown as { aa900686TreeCount?: number };
            const count = document.querySelectorAll(selector).length;
            const stable = count >= min && count === holder.aa900686TreeCount;
            holder.aa900686TreeCount = count;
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
   * @param name Название мапы.
   * @param mapId Идентификатор каталога мапы.
   */
  async selectTreeMap(name: string, mapId: number): Promise<void> {
    const title = this.getTreeMapTitle(name);
    const opened = new RegExp(`[?&]mapId=${mapId}(?:&|$)`);
    await test.step(`Выбрать мапу в левой секции [мапа=${name}, mapId=${mapId}]`, () =>
      expect(async () => {
        if (!opened.test(this.editorPage.url()))
          await title.click({ timeout: data.editorTimeoutMs / 4 });
        await this.editorPage.waitForURL(opened, { timeout: data.editorTimeoutMs / 4 });
        await this.parameterRows
          .first()
          .waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 4 });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Закрывает вкладку ECU Editor получателя без сохранения, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    this.editor = undefined;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${data.profileName}]`, () =>
      editor.close());
  }
}

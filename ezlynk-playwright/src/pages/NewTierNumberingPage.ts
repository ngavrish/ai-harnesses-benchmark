import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { NEW_TIER_NUMBERING as data } from '../testdata/newTierNumbering.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { selectTechnicianPortal } from './SharedCustomTierMapsRecipient.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type NewTierNumberingFixtures = Parameters<
  Parameters<typeof import('../testdata/newTierNumberingFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Тир профиля из ответа стенда. */
export type TierRecord = { id: number; name: string; isDefault: boolean };

/**
 * Техник A кейса AA-900700-001: собственная draft-копия "AAT-REAL ECMTCM 1" с тирами кейса,
 * её ECU Editor, меню профиля в шапке, экран "Manage tiers" и создание тира кнопкой "+";
 * подготовка и уборка кейса.
 */
export class NewTierNumberingPage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

  /** Вкладка ECU Editor копии кейса. */
  private editor: Page | undefined;

  /** Вход техником A выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /** Id тира, созданного кнопкой "+" (удаляется в Cleanup). */
  protected createdTierId: number | undefined;

  /**
   * Возвращает имя собственной копии профиля кейса (с меткой прогона).
   * @returns Имя копии.
   */
  protected get runProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает кастомные тиры, которые остаются на копии после подготовки.
   * @returns Имена тиров в порядке экрана.
   */
  protected get keptTierNames(): readonly string[] {
    return data.caseTiers;
  }

  /**
   * Возвращает id собственной копии профиля, созданной в Preconditions.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает открытую вкладку ECU Editor.
   * @returns Страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get editorMenuButton(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .dropdown-toggle');
  }

  /**
   * Находит корень дерева мап редактора: признак загруженного ECU Editor.
   * @returns Локатор заголовка корня дерева.
   */
  get editorTreeRoot(): Locator {
    return this.editorPage.locator('.root-catalog .nav-menu-header-container').first();
  }

  /**
   * Находит пункт меню профиля ECU Editor по точному тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getEditorMenuOption(text: string): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит опцию "Manage tiers" меню профиля.
   * @returns Локатор опции.
   */
  get manageTiersOption(): Locator {
    return this.getEditorMenuOption(data.menu.manageTiers);
  }

  /**
   * Находит столбцы тиров экрана "Manage tiers".
   * @returns Локатор столбцов.
   */
  get tierColumns(): Locator {
    return this.editorPage.locator('.tier-tree');
  }

  /**
   * Находит кнопку "+" экрана "Manage tiers".
   * @returns Локатор кнопки создания тира.
   */
  get addTierButton(): Locator {
    return this.editorPage.locator('.tier-add-plug.tier-add');
  }

  /**
   * Находит заголовок столбца тира по id.
   * @param tierId Идентификатор тира.
   * @returns Локатор заголовка тира.
   */
  getTierHeader(tierId: number): Locator {
    return this.editorPage.locator(`#tier_tree_${tierId} .tier-menu-header-container`);
  }

  /**
   * Находит заголовок столбца тира по имени.
   * @param name Имя тира.
   * @returns Локатор заголовка тира.
   */
  findTierHeaderByName(name: string): Locator {
    return this.editorPage.locator('.tier-menu-header-container').filter({
      has: this.editorPage.locator('.tier-menu-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Ставит ожидание ответа API вкладки ECU Editor.
   * @param method HTTP-метод запроса.
   * @param path Шаблон пути API.
   * @returns Функция ожидания успешного ответа внутри шага отчёта.
   */
  startEditorApiWait(method: string, path: RegExp): () => Promise<Response> {
    const pending = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === method && path.test(new URL(response.url()).pathname),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return async () => {
      const response =
        await test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
      await this.checkEqual(response.ok(), true, `успешный ответ ${method} ${path}`);
      return response;
    };
  }

  /**
   * Открывает путь стенда: ждём только DOM, нужные элементы и ответы API ждут вызывающие методы.
   * @param path Путь внутри веб-приложения.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.credentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN (клик "Access now", потерянный стендом,
   * повторяется).
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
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
   * Читает профили корня папки Cal ID в UI: папка открывается, и таблица догружает порции
   * прокруткой (нужный профиль может не попасть в первую порцию).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    return (await this.openFolder(folder)).profiles ?? [];
  }

  /**
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" окна удаления.
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileById(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.menu.delete);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет копии этого прогона с именем кейса из DRAFT и PUBLIC папки Cal ID.
   */
  async deleteRunProfiles(): Promise<void> {
    for (const folder of ['draft', 'public'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter(
        (item) => item.name === this.runProfileName && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
  }

  /**
   * Копирует профиль кейса из PUBLIC: вкладка INFO → 3dot → "Copy" (копия попадает в DRAFT).
   * @param sourceId Идентификатор профиля "AAT-REAL ECMTCM 1".
   * @returns Идентификатор копии.
   */
  async copyCaseProfile(sourceId: number): Promise<number> {
    await this.openProfileInfo('public', sourceId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.menu.copy);
    await copyName();
    await this.fill(this.copyNameInput, this.runProfileName);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const id = await this.submitProfileCopy(this.runProfileName);
    return id;
  }

  /**
   * Открывает копию кейса в ECU Editor: вкладка INFO → 3dot → "Open in Editor" (новая вкладка).
   */
  async openCaseEditor(): Promise<void> {
    await this.closeCaseEditor();
    await this.openProfileInfo('draft', this.caseId);
    await this.click(this.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    this.editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseId}]`, () => opened);
    const path = `${data.routes.editor}${this.caseId}`;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
      this.editorPage.waitForURL((url) => url.pathname === path, {
        timeout: data.editorTimeoutMs,
      }));
    await test.step(`Дождаться дерева мап ECU Editor [локатор=${this.editorTreeRoot}]`, () =>
      this.editorTreeRoot.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Нажимает кнопку с именем профиля в шапке ECU Editor.
   */
  async openEditorMenu(): Promise<void> {
    await this.click(this.editorMenuButton);
  }

  /**
   * Выбирает "Manage tiers" в открытом меню профиля и дожидается столбцов тиров.
   * @returns Тиры профиля из ответа стенда.
   */
  async openManageTiers(): Promise<TierRecord[]> {
    const listed = this.startEditorApiWait('GET', data.api.tiersList);
    await this.click(this.manageTiersOption);
    const tiers = (await (await listed()).json()) as TierRecord[];
    await test.step(`Дождаться столбцов тиров [экран=${data.menu.manageTiers}]`, () =>
      this.tierColumns.first().waitFor({ timeout: data.editorTimeoutMs }));
    await this.checkElementCount(this.tierColumns, tiers.length);
    return tiers;
  }

  /**
   * Читает тиры копии кейса через API экрана "Manage tiers" во вкладке редактора.
   * @returns Тиры профиля.
   */
  async readProfileTiers(): Promise<TierRecord[]> {
    const path = `/api/ECUProfile/${this.caseId}/ECUProfileTiers/listWithMap/`;
    return test.step(`Прочитать тиры профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Тиры профиля: HTTP ${response.status}`);
        const body = (await response.json()) as TierRecord[];
        return body.map(({ id, name, isDefault }) => ({ id, name, isDefault }));
      }, path));
  }

  /**
   * Удаляет тир на экране "Manage tiers": hover заголовка → 3dot → "Remove" → "Remove" окна "REMOVE TIER".
   * @param tierId Идентификатор тира.
   */
  async removeTier(tierId: number): Promise<void> {
    const header = this.getTierHeader(tierId);
    await this.hover(header);
    await this.click(header.locator('a.more-dropdown'));
    await this.click(
      header
        .locator('.dropdown-menu li span')
        .filter({ hasText: formatExactText(data.menu.remove) }),
    );
    const modalButton = this.editorPage
      .locator('.tier-remove-modal .modal-footer button')
      .filter({ hasText: formatExactText(data.menu.remove) });
    await this.waitFor(modalButton);
    const removed = this.startEditorApiWait('DELETE', data.api.removeTier);
    await this.click(modalButton);
    await removed();
    await this.waitFor(this.editorPage.locator(`#tier_tree_${tierId}`), 'detached');
  }

  /**
   * Удаляет на открытом экране "Manage tiers" кастомные тиры вне набора кейса и сверяет остаток.
   * @param tiers Тиры профиля из ответа экрана.
   */
  async trimCaseTiers(tiers: TierRecord[]): Promise<void> {
    const kept = this.keptTierNames;
    const extras = tiers.filter((tier) => !tier.isDefault && !kept.includes(tier.name));
    for (const tier of extras) await this.removeTier(tier.id);
    const custom = (await this.readProfileTiers()).filter((tier) => !tier.isDefault);
    await this.checkDeepEqual(
      custom.map((tier) => tier.name),
      [...kept],
      'кастомные тиры копии кейса',
    );
  }

  /**
   * Готовит тиры копии кейса: на экране "Manage tiers" остаются только кастомные тиры кейса.
   */
  protected async prepareCaseTiers(): Promise<void> {
    await this.openCaseEditor();
    await this.openEditorMenu();
    await this.trimCaseTiers(await this.openManageTiers());
    await this.closeCaseEditor();
  }

  /**
   * Закрывает вкладку ECU Editor, если она открыта.
   */
  async closeCaseEditor(): Promise<void> {
    const editor = this.editor;
    this.editor = undefined;
    if (!editor || editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${this.runProfileName}]`, () =>
      editor.close());
  }

  /**
   * Удаляет тир, созданный кнопкой "+", если экран "Manage tiers" с ним ещё открыт.
   */
  async removeCreatedTier(): Promise<void> {
    const tierId = this.createdTierId;
    if (tierId === undefined || !this.editor || this.editor.isClosed()) return;
    if (!(await this.getTierHeader(tierId).isVisible())) return;
    await this.removeTier(tierId);
    this.createdTierId = undefined;
  }

  /**
   * Preconditions: вход техником A, уборка остатков прогона, draft-копия "AAT-REAL ECMTCM 1" с тирами
   * кейса (Tier #1, переименованный Tier #2, Tier #3), стартовая страница "ECU Profiles".
   */
  async prepareTierCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteRunProfiles();
    const source = [findSeededProfile(data.sourceProfileName)].filter(
      (profile) => profile !== undefined,
    );
    await this.checkEqual(source.length, 1, `профилей "${data.sourceProfileName}" в PUBLIC`);
    this.caseProfileId = await this.copyCaseProfile(source[0]?.id ?? 0);
    await this.prepareCaseTiers();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Cleanup: "Tier #4" удаляется ("Remove"), ECU Editor закрывается, копия прогона удаляется.
   */
  async cleanUpTierCase(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    await cleanUpAll([
      () => this.removeCreatedTier(),
      () => this.closeCaseEditor(),
      () => this.deleteRunProfiles(),
    ]);
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900700-001: "+" на экране "Manage tiers" создаёт тир "Tier #N", где N на единицу
   * больше наибольшего числа в именах существующих тиров "Tier #".
   * @param fixtures Техник A после Preconditions и текст пункта 4.1.
   */
  static async checkNewTierNumber({
    newTierNumberingPage: page,
    expectedResult,
  }: NewTierNumberingFixtures): Promise<void> {
    // Шаг 1: открыть собственный профиль в ECU Editor.
    await page.openCaseEditor();
    await page.checkText(page.editorMenuButton, formatExactText(data.profileName));

    // Шаг 2: кнопка с именем профиля в шапке; 2.1 — меню профиля с опцией "Manage tiers".
    await page.openEditorMenu();
    await page.checkVisibility(page.getEditorMenuOption(data.menu.profileInfo), data.expected.menu);
    await page.checkVisibility(page.manageTiersOption, data.expected.menu);

    // Шаг 3: "Manage tiers"; N считается по именам тиров на экране перед созданием.
    const before = await page.openManageTiers();
    const numbers = before
      .map((tier) => data.tierNumberPattern.exec(tier.name)?.[1])
      .filter((value): value is string => value !== undefined)
      .map(Number);
    await page.checkMinimum(numbers.length, 1, 'тиры с именем "Tier #<число>"');
    const newName = `${data.tierPrefix}${Math.max(...numbers) + 1}`;

    // Шаг 4: создать тир кнопкой "+".
    const added = page.startEditorApiWait('POST', data.api.addTier);
    await page.click(page.addTierButton);
    const request = (await added()).request().postDataJSON() as { name?: string };
    await page.checkElementCount(page.tierColumns, before.length + 1, expectedResult);
    const after = await page.readProfileTiers();
    const beforeIds = new Set(before.map((tier) => tier.id));
    const created = after.filter((tier) => !beforeIds.has(tier.id));
    page.createdTierId = created[0]?.id;

    // 4.1 — имя нового тира "Tier #N", N = max + 1 (по данным кейса — "Tier #4").
    await page.checkEqual(
      newName,
      `${data.tierPrefix}${data.expectedTierNumber}`,
      'имя следующего тира по данным кейса',
      expectedResult,
    );
    await page.checkEqual(request.name, newName, 'имя тира в запросе создания', expectedResult);
    await page.checkVisibility(page.findTierHeaderByName(newName), expectedResult);
    await page.checkDeepEqual(
      created.map((tier) => tier.name),
      [newName],
      'новые тиры профиля',
      expectedResult,
    );
  }
}

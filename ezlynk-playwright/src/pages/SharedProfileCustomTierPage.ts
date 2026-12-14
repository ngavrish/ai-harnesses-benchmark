import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { SHARED_PROFILE_CUSTOM_TIER as data } from '../testdata/sharedProfileCustomTier.js';
import { SharedProfileDefaultTierPage } from './SharedProfileDefaultTierPage.js';

type SharedProfileCustomTierFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfileCustomTierFixtures.js').test>[2]
>[0];

/** Тир профиля из списка тиров профиля. */
type ProfileTier = { id: number; name?: string; isDefault?: boolean };

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/**
 * Вкладка "SHARED BY ME" техника A: шара Preconditions технику B ("AAT-REAL ECMTCM 1"
 * и "AAT-REAL ECMTCM public"), запись техника B, секция "AVAILABLE FOR SHARING" окна
 * "My shared ECU profiles" и выбор тира не расшаренного профиля "AAT-REAL pub 5".
 * Preconditions дополнительно гарантируют кастомный тир "AA-900867 custom" у "AAT-REAL pub 5"
 * через ECU Editor; Cleanup — тир "Full access", "Done" и "Delete shares".
 */
export class SharedProfileCustomTierPage extends SharedProfileDefaultTierPage {
  /**
   * Возвращает имя техника B кейса AA-900867-001 для названий шагов.
   * @returns "Name displayed" техника B.
   */
  protected override get recipientLabel(): string {
    return data.recipientForm.name;
  }

  /**
   * Находит контрол выбора тира профиля кейса в секции "AVAILABLE FOR SHARING".
   * @returns Локатор дропдауна тира.
   */
  get tierDropdown(): Locator {
    return this.findAvailableProfile(data.profile).locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown',
    );
  }

  /**
   * Находит выбранный тир профиля кейса (текст контрола выбора тира).
   * @returns Локатор текста выбранного тира.
   */
  get tierMatch(): Locator {
    return this.tierDropdown.locator('app-dropdown-match .content');
  }

  /**
   * Находит видимые пункты открытого выбора тира профиля кейса.
   * @returns Локатор текста пунктов.
   */
  get tierOptions(): Locator {
    return this.tierDropdown.locator('app-dropdown-item:visible .text-column');
  }

  /**
   * Находит пункт выбора тира с точным именем.
   * @param name Имя тира.
   * @returns Локатор пункта.
   */
  findTierOption(name: string): Locator {
    return this.tierOptions.filter({ hasText: buildExactText(name) });
  }

  /**
   * Читает тиры профиля кейса из списка тиров профиля (запрос с cookie сессии техника A).
   * @returns Тиры профиля.
   */
  async readProfileTiers(): Promise<ProfileTier[]> {
    const path = data.api.tiersList;
    return test.step(`Прочитать тиры профиля [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href);
      if (!response.ok()) throw new Error(`Список тиров профиля не получен: ${response.status()}`);
      return (await response.json()) as ProfileTier[];
    });
  }

  /**
   * Проверяет наличие тира с точным именем в списке тиров профиля.
   * @param tiers Тиры профиля.
   * @returns Признак наличия кастомного тира кейса.
   */
  hasCustomTier(tiers: ProfileTier[]): boolean {
    return this.countCustomTiers(tiers) > 0;
  }

  /**
   * Считает кастомные (не по умолчанию) тиры с именем тира кейса.
   * @param tiers Тиры профиля.
   * @returns Число таких тиров.
   */
  countCustomTiers(tiers: ProfileTier[]): number {
    return tiers.filter((tier) => tier.isDefault === false && tier.name?.trim() === data.customTier)
      .length;
  }

  /**
   * Ставит ожидание ответа API на вкладке ECU Editor с тайм-аутом загрузки редактора.
   * @param editor Вкладка ECU Editor.
   * @param method HTTP-метод.
   * @param path Путь запроса.
   * @returns Ожидание ответа.
   */
  startEditorWait(editor: Page, method: string, path: string): Promise<Response> {
    const pending = editor.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.editorTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается ответа API редактора и проверяет его успешность.
   * @param name Метод и путь запроса для отчёта.
   * @param pending Ожидание ответа из startEditorWait.
   * @returns Ответ стенда.
   */
  async waitForEditorResponse(name: string, pending: Promise<Response>): Promise<Response> {
    const response = await test.step(`Дождаться HTTP-ответа [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`Неуспешный ответ ${name}: ${response.status()}`);
    return response;
  }

  /**
   * Дожидается элемента ECU Editor с тайм-аутом загрузки редактора.
   * @param locator Локатор элемента редактора.
   */
  async waitForEditorElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента редактора [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Открывает экран "Manage tiers" профиля кейса в ECU Editor на новой вкладке.
   * @param editor Новая вкладка того же контекста браузера.
   * @returns Тиры профиля из ответа стенда.
   */
  async openManageTiers(editor: Page): Promise<ProfileTier[]> {
    const url = new URL(data.routes.editor, this.page.url()).href;
    await test.step(`Открыть страницу ECU Editor [URL=${url}]`, () =>
      editor.goto(url, { timeout: data.editorTimeoutMs }));
    const profileName = editor.locator('.dropdown-toggle .ecu-profile-name');
    await this.waitForEditorElement(profileName);
    const listed = this.startEditorWait(editor, 'GET', data.api.tiersList);
    await this.click(profileName);
    await this.click(
      editor
        .locator('ul.dropdown-menu-header-right li')
        .filter({ hasText: buildExactText(data.menu.manageTiers) }),
    );
    const response = await this.waitForEditorResponse(`GET ${data.api.tiersList}`, listed);
    await this.waitForEditorElement(editor.locator('.tier-tree').first());
    return (await response.json()) as ProfileTier[];
  }

  /**
   * Читает id столбцов тиров экрана "Manage tiers".
   * @param columns Локатор столбцов тиров.
   * @returns Id столбцов вида tier_tree_<tierId>.
   */
  async readColumnIds(columns: Locator): Promise<string[]> {
    return test.step(`Прочитать столбцы тиров [локатор=${columns}]`, () =>
      columns.evaluateAll((items) => items.map((item) => item.id)));
  }

  /**
   * Создаёт тир кнопкой "+" и находит его среди тиров, которых не было до нажатия:
   * ответ на добавление пустой, а номер в имени стенд берёт следующий свободный.
   * @param editor Вкладка ECU Editor с открытым экраном "Manage tiers".
   * @param before Тиры профиля до нажатия "+".
   * @returns Id созданного тира.
   */
  async createTier(editor: Page, before: ProfileTier[]): Promise<number> {
    const columns = editor.locator('.tier-tree');
    const known = new Set(await this.readColumnIds(columns));
    const added = this.startEditorWait(editor, 'POST', data.api.addTier);
    await this.click(editor.locator('.tier-add-plug.tier-add'));
    await this.waitForEditorResponse(`POST ${data.api.addTier}`, added);
    // Ответ на добавление пустой: новый тир — столбец, которого не было до нажатия "+".
    await this.waitForEditorElement(columns.nth(before.length));
    const fresh = (await this.readColumnIds(columns)).filter((id) => !known.has(id));
    const [columnId] = fresh;
    if (!columnId || fresh.length !== 1)
      throw new Error(`Предусловие не выполнено: новых столбцов тиров ${fresh.length}, ожидался 1`);
    return Number(columnId.replace('tier_tree_', ''));
  }

  /**
   * Переименовывает тир: 3dot в шапке столбца тира → "Rename" → имя в поле и Enter.
   * @param editor Вкладка ECU Editor с открытым экраном "Manage tiers".
   * @param tierId Id тира.
   */
  async renameTier(editor: Page, tierId: number): Promise<void> {
    const header = editor.locator(`#tier_tree_${tierId} .tier-menu-header-container`);
    await this.hover(header);
    await this.click(header.locator('a.more-dropdown'));
    await this.click(
      header
        .locator('.dropdown-menu li span')
        .filter({ hasText: buildExactText(data.menu.renameTier) }),
    );
    const input = header.locator('textarea');
    await this.fill(input, data.customTier);
    const path = data.api.buildRenameTier(tierId);
    const renamed = this.startEditorWait(editor, 'PUT', path);
    await this.press(input, 'Enter');
    const response = await this.waitForEditorResponse(`PUT ${path}`, renamed);
    const body = response.request().postDataJSON() as { value?: string } | null;
    await this.checkEqual(body?.value, data.customTier, 'имя тира в запросе переименования');
    await this.checkText(header.locator('.tier-menu-name'), buildExactText(data.customTier));
  }

  /**
   * Preconditions: гарантирует кастомный тир "AA-900867 custom" у "AAT-REAL pub 5". Если тира нет,
   * создаёт его в ECU Editor ("Manage tiers" → "+" → "Rename") на отдельной вкладке. Тир — данные
   * кейса (PREP-NEW-867): он общий для вариантов и не удаляется.
   */
  async ensureCustomTier(): Promise<void> {
    if (this.hasCustomTier(await this.readProfileTiers())) {
      await this.checkSingleCustomTier();
      return;
    }
    const editor = await this.page.context().newPage();
    try {
      const before = await this.openManageTiers(editor);
      // Тир мог появиться между чтением списка и открытием редактора (параллельный вариант).
      if (!this.hasCustomTier(before))
        await this.renameTier(editor, await this.createTier(editor, before));
    } finally {
      // Ошибка закрытия вкладки не должна подменять исходную ошибку подготовки.
      await test.step(`Закрыть вкладку ECU Editor [путь=${data.routes.editor}]`, () =>
        editor.close().catch(() => undefined));
    }
    await this.checkSingleCustomTier();
  }

  /**
   * Проверяет, что у профиля ровно один кастомный тир кейса: дубликат (параллельный вариант)
   * сломал бы проверку пунктов выбора тира, поэтому он — ошибка подготовки, а не 1.1.
   */
  async checkSingleCustomTier(): Promise<void> {
    const count = this.countCustomTiers(await this.readProfileTiers());
    if (count !== 1)
      throw new Error(
        `Предусловие не выполнено: у профиля "${data.profile}" ${count} кастомных тиров "${data.customTier}", ожидался 1`,
      );
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, кастомный тир
   * "AA-900867 custom" у "AAT-REAL pub 5", шара ECMTCM 1 и ECMTCM public, стартовая страница —
   * запись техника B на вкладке "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await this.prepareSharedByMe(recipientEmail);
    await this.ensureCustomTier();
    await this.createPreconditionShare();
    await this.openSharedByMeWithRecipient();
    await this.openRecipientCalIds();
  }

  /**
   * Шаг 1: нажимает "[N] profiles" записи Cal ID и открывает выбор тира профиля "AAT-REAL pub 5"
   * в секции "AVAILABLE FOR SHARING".
   */
  async openTierChoice(): Promise<void> {
    await this.openAvailableForSharing();
    // Ровно одна строка профиля: иначе пункты выбора тира считались бы по нескольким строкам.
    await this.checkElementCount(this.findAvailableProfile(data.profile), 1);
    // Исходный тир — "Full access": иначе 2.1 прошёл бы и без выбора тира на шаге 2.
    await this.checkText(this.tierMatch, buildExactText(data.fullTier));
    await this.openTierDropdown();
  }

  /**
   * Выбирает тир в открытом выборе тира профиля кейса.
   * @param name Имя тира.
   */
  async selectTier(name: string): Promise<void> {
    await this.click(this.findTierOption(name));
    // Выбор закрывает список с задержкой: без ожидания повторный клик по контролу открыл бы его снова.
    await this.checkElementCount(this.tierOptions, 0);
  }

  /**
   * Открывает выбор тира профиля кейса. Нажатие сразу после закрытия списка стенд может
   * пропустить, поэтому нажатие повторяется, только пока пункты не показаны.
   */
  async openTierDropdown(): Promise<void> {
    await test.step(`Открыть выбор тира [профиль=${data.profile}]`, () =>
      expect(async () => {
        if ((await this.tierOptions.count()) === 0) await this.tierDropdown.click();
        await this.tierOptions.first().waitFor({ state: 'visible', timeout: 3_000 });
      }).toPass({ timeout: 30_000 }));
  }

  /**
   * Закрывает выбор тира повторным нажатием на контрол, если он открыт: Escape закрывает всё окно.
   */
  async closeTierChoice(): Promise<void> {
    if ((await this.tierOptions.count()) === 0) return;
    await this.click(this.tierDropdown.locator('app-dropdown-match'));
    await this.checkElementCount(this.tierOptions, 0);
  }

  /**
   * Cleanup: выбирает у "AAT-REAL pub 5" тир "Full access" и закрывает окно кнопкой "Done",
   * не добавляя профиль в шару.
   */
  async closeWithDone(): Promise<void> {
    if ((await this.profilesModal.count()) === 0) return;
    await this.closeTierChoice();
    if ((await this.tierDropdown.count()) === 1) {
      const current = ((await this.tierMatch.textContent()) ?? '').trim();
      if (current !== data.fullTier) {
        await this.openTierDropdown();
        await this.selectTier(data.fullTier);
      }
      await this.checkText(this.tierMatch, buildExactText(data.fullTier));
    }
    // Сохраняет ли "Done" тир не отмеченного профиля, неизвестно: ждётся только перечитывание списка шар.
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const reloaded = this.startApiWait('GET', path);
    await this.click(this.doneButton);
    await test.step(`Дождаться списка шар техника B [путь=${path}]`, () => reloaded);
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Сценарий AA-900867-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B,
   * пункты выбора тира профиля "AAT-REAL pub 5" в секции "AVAILABLE FOR SHARING" и выбор
   * кастомного тира "AA-900867 custom".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" и текст пункта 2.1.
   */
  static async checkSharedProfileCustomTier({
    sharedProfileCustomTierPage: page,
    expectedResult,
  }: SharedProfileCustomTierFixtures): Promise<void> {
    // Шаг 1: выбор тира профиля "AAT-REAL pub 5" в секции "AVAILABLE FOR SHARING".
    await page.openTierChoice();

    // 1.1: тиры по умолчанию и кастомный тир — отдельными проверками.
    await page.checkElementCount(page.findTierOption(data.basicTier), 1, data.expected.options);
    await page.checkElementCount(page.findTierOption(data.fullTier), 1, data.expected.options);
    await page.checkElementCount(page.findTierOption(data.customTier), 1, data.expected.options);

    // Шаг 2: тир "AA-900867 custom".
    await page.selectTier(data.customTier);

    // 2.1: у профиля отображается выбранный кастомный тир.
    await page.checkText(page.tierMatch, buildExactText(data.customTier), expectedResult);
  }
}

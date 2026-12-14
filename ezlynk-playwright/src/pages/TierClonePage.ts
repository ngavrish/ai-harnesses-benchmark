import { test, type Locator } from '@playwright/test';
import { NEW_TIER_NUMBERING as tiersData } from '../testdata/newTierNumbering.js';
import { TIER_CLONE as data } from '../testdata/tierClone.js';
import { expect } from '../ui/failureEvidence.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { TierDeletePage } from './TierDeletePage.js';

type TierCloneFixtures = Parameters<
  Parameters<typeof import('../testdata/tierCloneFixtures.js').test>[2]
>[0];

/** Тир профиля с набором мап из ответа стенда. */
type TierCatalog = { id: number; name: string; isDefault: boolean; mapCatalogIds: number[] };

/** Тело запроса клонирования тира. */
type CloneRequest = { profileId?: number; tierId?: number; newTierName?: string };

/**
 * Техник A кейса AA-900703-001: собственная draft-копия "AAT-REAL ECMTCM 1" с тирами "Tier #1" и
 * "Tier #3" (в "Tier #3" отмечены "Vehicle Speed Limits" и "Traction Control"); клонирование
 * "Tier #3" на экране "Manage tiers".
 */
export class TierClonePage extends TierDeletePage {
  /** Id мап кейса в дереве экрана "Manage tiers" по названию мапы. */
  private readonly tierMapIds = new Map<string, number>();

  /**
   * Возвращает имя собственной копии профиля кейса AA-900703 (с меткой прогона).
   * @returns Имя копии.
   */
  protected override get runProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает кастомные тиры копии кейса.
   * @returns Имена тиров.
   */
  protected override get keptTierNames(): readonly string[] {
    return data.keptTiers;
  }

  /**
   * Находит заголовок корня дерева экрана "Manage tiers" (тот же заголовок есть в левом меню).
   * @returns Локатор заголовка корня.
   */
  get tierTreeRootHeader(): Locator {
    return this.editorPage
      .locator('[id^="tiers_menu_"][id$="_title"] .nav-menu-header')
      .filter({ hasText: formatExactText(data.mapRoot) });
  }

  /**
   * Находит строку мапы дерева экрана "Manage tiers" по полному названию (название в строке задвоено).
   * @param name Название мапы.
   * @returns Локатор строки заголовка мапы (id вида tiers_menu_<mapId>_title).
   */
  findTierTreeMap(name: string): Locator {
    return this.editorPage.locator(data.tierTreeTitles).filter({
      has: this.editorPage.locator('.name-fullname', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит чекбокс доступа тира к мапе.
   * @param tierId Идентификатор тира.
   * @param mapId Идентификатор каталога мапы.
   * @returns Локатор чекбокса.
   */
  getTierMapCheckbox(tierId: number, mapId: number): Locator {
    return this.editorPage.locator(`#tier_${tierId}_${mapId}_input`);
  }

  /**
   * Находит отображаемое имя тира в заголовке его столбца.
   * @param tierId Идентификатор тира.
   * @returns Локатор имени тира.
   */
  getTierName(tierId: number): Locator {
    return this.getTierHeader(tierId).locator('.tier-menu-name');
  }

  /**
   * Возвращает id мапы кейса, прочитанный в Preconditions.
   * @param name Название мапы.
   * @returns Идентификатор каталога мапы.
   */
  readCaseMapId(name: string): number {
    const mapId = this.tierMapIds.get(name);
    if (mapId === undefined) throw new Error(`Мапа "${name}" не отмечена в Preconditions`);
    return mapId;
  }

  /**
   * Читает тиры копии кейса вместе с наборами мап через API экрана "Manage tiers".
   * @returns Тиры профиля с mapCatalogIds.
   */
  async readTierCatalogs(): Promise<TierCatalog[]> {
    const path = `/api/ECUProfile/${this.caseId}/ECUProfileTiers/listWithMap/`;
    return test.step(`Прочитать мапы тиров профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Тиры профиля: HTTP ${response.status}`);
        const body = (await response.json()) as TierCatalog[];
        return body.map(({ id, name, isDefault, mapCatalogIds }) => ({
          id,
          name,
          isDefault,
          mapCatalogIds: [...mapCatalogIds].sort((a, b) => a - b),
        }));
      }, path));
  }

  /**
   * Раскрывает корень дерева "Manage tiers", пока мапа скрыта (клик по раскрытому корню свернул бы его),
   * и читает id мапы из id её строки.
   * @param name Название мапы.
   * @returns Идентификатор каталога мапы.
   */
  async readTierTreeMapId(name: string): Promise<number> {
    const title = this.findTierTreeMap(name);
    const fullName = title.locator('.name-fullname');
    await test.step(`Открыть дерево мап [корень=${data.mapRoot}, мапа=${name}]`, () =>
      expect(async () => {
        if (!(await fullName.isVisible()))
          await this.tierTreeRootHeader.click({ timeout: tiersData.editorTimeoutMs / 8 });
        await fullName.waitFor({ state: 'visible', timeout: tiersData.editorTimeoutMs / 24 });
      }).toPass({ timeout: tiersData.editorTimeoutMs }));
    const id = await this.getAttribute(title, 'id', { required: true });
    const match = /^tiers_menu_(\d+)_title$/.exec(id);
    if (!match) throw new Error(`Неожиданный id узла мапы: ${id}`);
    return Number(match[1]);
  }

  /**
   * Отмечает мапу в столбце тира и дожидается автосохранения доступа.
   * @param tierId Идентификатор тира.
   * @param name Название мапы.
   */
  async selectTierMap(tierId: number, name: string): Promise<void> {
    const mapId = await this.readTierTreeMapId(name);
    this.tierMapIds.set(name, mapId);
    const checkbox = this.getTierMapCheckbox(tierId, mapId);
    if (await checkbox.isChecked()) return;
    const saved = this.startEditorApiWait('PUT', data.api.addCatalogs);
    // check() не подходит: состояние поля меняется асинхронно после ответа стенда.
    await this.click(checkbox);
    const body = (await saved()).request().postDataJSON() as { mapCatalogId: number };
    await this.checkEqual(body.mapCatalogId, mapId, `мапа "${name}" в запросе доступа тира`);
    await this.checkCheckbox(checkbox);
  }

  /**
   * Preconditions по тирам: на копии остаются "Tier #1" и "Tier #3", в "Tier #3" отмечаются мапы
   * кейса, редактор закрывается.
   */
  protected override async prepareCaseTiers(): Promise<void> {
    await this.openCaseEditor();
    await this.openEditorMenu();
    await this.trimCaseTiers(await this.openManageTiers());
    const source = (await this.readTierCatalogs()).find((tier) => tier.name === data.sourceTier);
    if (!source) throw new Error(`Предусловие не выполнено: у копии нет тира ${data.sourceTier}`);
    for (const name of data.tierMaps) await this.selectTierMap(source.id, name);
    const saved = (await this.readTierCatalogs()).find((tier) => tier.id === source.id);
    await this.checkDeepEqual(
      data.tierMaps.map((name) => saved?.mapCatalogIds.includes(this.readCaseMapId(name))),
      data.tierMaps.map(() => true),
      `мапы кейса в тире ${data.sourceTier}`,
    );
    await this.closeCaseEditor();
  }

  /**
   * Сценарий AA-900703-001: клон "Tier #3" получает все настройки доступа к мапам исходного тира и
   * имя "Tier #N" по правилу нового тира.
   * @param fixtures Техник A после Preconditions и текст пункта 5.2.
   */
  static async checkTierClone({
    tierClonePage: page,
    expectedResult,
  }: TierCloneFixtures): Promise<void> {
    // Шаг 1: открыть собственный профиль в ECU Editor.
    await page.openCaseEditor();
    await page.checkText(page.editorMenuButton, formatExactText(data.profileName));

    // Шаг 2: кнопка с именем профиля в шапке; 2.1 — меню профиля с опцией "Manage tiers".
    await page.openEditorMenu();
    await page.checkVisibility(
      page.getEditorMenuOption(tiersData.menu.profileInfo),
      data.expected.menu,
    );
    await page.checkVisibility(page.manageTiersOption, data.expected.menu);

    // Шаг 3: "Manage tiers"; 3.1 — экран тиров открыт.
    const listed = await page.openManageTiers();
    await page.checkElementCount(page.tierColumns, listed.length, data.expected.screen);
    await page.checkVisibility(page.addTierButton, data.expected.screen);
    for (const name of data.keptTiers)
      await page.checkVisibility(page.findTierHeaderByName(name), data.expected.screen);
    const before = await page.readTierCatalogs();
    const source = before.find((tier) => tier.name === data.sourceTier);
    if (!source) throw new Error(`У копии нет тира ${data.sourceTier}`);
    const numbers = before
      .map((tier) => tiersData.tierNumberPattern.exec(tier.name)?.[1])
      .filter((value): value is string => value !== undefined)
      .map(Number);
    const newName = `${tiersData.tierPrefix}${Math.max(...numbers) + 1}`;

    // Шаг 4: 3dot тира "Tier #3".
    await page.hover(page.getTierHeader(source.id));
    await page.click(page.getTierHeader(source.id).locator('a.more-dropdown'));

    // Шаг 5: "Clone".
    const cloned = page.startEditorApiWait('POST', data.api.cloneTier);
    await page.click(page.getTierMenuOption(source.id, data.menu.clone));
    const request = (await cloned()).request().postDataJSON() as CloneRequest;
    const beforeIds = new Set(before.map((tier) => tier.id));
    const created = (await page.readTierCatalogs()).filter((tier) => !beforeIds.has(tier.id));
    page.createdTierId = created[0]?.id;
    const clone = created[0];

    // 5.1 — тир клонирован со всеми настройками доступа к мапам "Tier #3".
    await page.checkEqual(created.length, 1, 'число новых тиров профиля', data.expected.cloned);
    await page.checkEqual(
      request.tierId,
      source.id,
      'клонируемый тир в запросе',
      data.expected.cloned,
    );
    await page.checkDeepEqual(
      clone?.mapCatalogIds,
      source.mapCatalogIds,
      `мапы клона = мапы ${data.sourceTier}`,
      data.expected.cloned,
    );
    await page.checkElementCount(page.tierColumns, before.length + 1, data.expected.cloned);
    for (const name of data.tierMaps) {
      const mapId = await page.readTierTreeMapId(name);
      await page.checkCheckbox(
        page.getTierMapCheckbox(clone?.id ?? 0, mapId),
        {},
        data.expected.cloned,
      );
    }

    // 5.2 — имя клона выбрано как у нового тира: "Tier #N" (по данным кейса — "Tier #4").
    await page.checkEqual(
      newName,
      `${tiersData.tierPrefix}${tiersData.expectedTierNumber}`,
      'имя следующего тира по данным кейса',
      expectedResult,
    );
    await page.checkEqual(request.newTierName, newName, 'имя клона в запросе', expectedResult);
    await page.checkEqual(clone?.name, newName, 'имя клона в тирах профиля', expectedResult);
    await page.checkText(
      page.getTierName(clone?.id ?? 0),
      formatExactText(newName),
      expectedResult,
    );
  }
}

import type { Locator } from '@playwright/test';
import { NEW_TIER_NUMBERING as tiersData } from '../testdata/newTierNumbering.js';
import { TIER_MAP_ACCESS as data } from '../testdata/tierMapAccess.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { TierClonePage } from './TierClonePage.js';

type TierMapAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/tierMapAccessFixtures.js').test>[2]
>[0];

/** Тир профиля из ответа экрана "Manage tiers" вместе с набором мап. */
type ListedTier = { id: number; name: string; mapCatalogIds?: number[] };

/**
 * Техник A кейса AA-900704-001: собственная draft-копия "AAT-REAL ECMTCM 1" с тирами "Tier #1",
 * "Tier #3" и созданным кнопкой "+" тиром "Tier #4"; отметка мапы "Vehicle Speed Limits" в столбце
 * "Tier #4", закрытие экрана "Manage tiers" крестиком и повторное открытие.
 */
export class TierMapAccessPage extends TierClonePage {
  /**
   * Возвращает имя собственной копии профиля кейса AA-900704 (с меткой прогона).
   * @returns Имя копии.
   */
  protected override get runProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает кастомные тиры копии до создания тестового тира.
   * @returns Имена тиров.
   */
  protected override get keptTierNames(): readonly string[] {
    return data.keptTiers;
  }

  /**
   * Находит крестик закрытия экрана "Manage tiers".
   * @returns Локатор крестика.
   */
  get manageTiersCloseButton(): Locator {
    return this.editorPage.locator(data.closeManageTiers);
  }

  /**
   * Preconditions по тирам: на копии остаются "Tier #1" и "Tier #3", кнопкой "+" создаётся
   * "Tier #4", мапа "Vehicle Speed Limits" в "Tier #4" не отмечена, редактор закрывается.
   */
  protected override async prepareCaseTiers(): Promise<void> {
    await this.openCaseEditor();
    await this.openEditorMenu();
    await this.trimCaseTiers(await this.openManageTiers());
    const before = await this.readProfileTiers();
    const added = this.startEditorApiWait('POST', tiersData.api.addTier);
    await this.click(this.addTierButton);
    const request = (await added()).request().postDataJSON() as { name?: string };
    await this.checkEqual(request.name, data.testTierName, 'имя тира в запросе создания');
    const beforeIds = new Set(before.map((tier) => tier.id));
    const created = (await this.readTierCatalogs()).filter((tier) => !beforeIds.has(tier.id));
    this.createdTierId = created[0]?.id;
    await this.checkDeepEqual(
      created.map((tier) => tier.name),
      [data.testTierName],
      'тир, созданный кнопкой "+"',
    );
    await this.waitFor(this.findTierHeaderByName(data.testTierName));
    const mapId = await this.readTierTreeMapId(data.tierMap);
    await this.checkEqual(
      created[0]?.mapCatalogIds.includes(mapId),
      false,
      `мапа "${data.tierMap}" в данных тира ${data.testTierName} до кейса`,
    );
    await this.checkCheckbox(this.getTierMapCheckbox(this.readTestTierId(), mapId), { not: true });
    await this.closeCaseEditor();
  }

  /**
   * Сценарий AA-900704-001: доступ "Tier #4" к мапе "Vehicle Speed Limits", отмеченный на экране
   * "Manage tiers", сохраняется и отображается после закрытия и повторного открытия экрана.
   * @param fixtures Техник A после Preconditions и текст пункта 6.1.
   */
  static async checkSavedTierMapAccess({
    tierMapAccessPage: page,
    expectedResult,
  }: TierMapAccessFixtures): Promise<void> {
    const tierId = page.readTestTierId();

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

    // Шаг 3: "Manage tiers"; столбец тира "Tier #4" на экране.
    await page.openManageTiers();
    await page.checkVisibility(page.getTierHeader(tierId));
    await page.checkText(page.getTierName(tierId), formatExactText(data.testTierName));

    // Шаг 4: отметить мапу "Vehicle Speed Limits" в столбце "Tier #4" (автосохранение).
    const mapId = await page.readTierTreeMapId(data.tierMap);
    const checkbox = page.getTierMapCheckbox(tierId, mapId);
    await page.checkCheckbox(checkbox, { not: true });
    await page.selectTierMap(tierId, data.tierMap);

    // Шаг 5: закрыть экран крестиком (отдельной кнопки сохранения нет).
    await page.click(page.manageTiersCloseButton);
    await page.checkElementCount(page.tierColumns, 0);
    await page.checkVisibility(page.editorMenuButton);

    // Шаг 6: снова открыть "Manage tiers" и проверить столбец "Tier #4".
    await page.openEditorMenu();
    const reopened = (await page.openManageTiers()) as ListedTier[];
    await page.checkVisibility(page.getTierHeader(tierId));
    await page.readTierTreeMapId(data.tierMap);

    // 6.1 — в настройках тира отображается сохранённый выбор доступа к мапам.
    await page.checkCheckbox(checkbox, {}, expectedResult);
    await page.checkEqual(
      reopened.find((tier) => tier.id === tierId)?.mapCatalogIds?.includes(mapId),
      true,
      `мапа "${data.tierMap}" в тире ${data.testTierName} на повторно открытом экране`,
      expectedResult,
    );
    const saved = (await page.readTierCatalogs()).find((tier) => tier.id === tierId);
    await page.checkEqual(
      saved?.mapCatalogIds.includes(mapId),
      true,
      `мапа "${data.tierMap}" в сохранённых данных тира ${data.testTierName}`,
      expectedResult,
    );
  }
}

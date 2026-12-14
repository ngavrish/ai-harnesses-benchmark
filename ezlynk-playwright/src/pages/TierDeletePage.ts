import type { Locator } from '@playwright/test';
import { NEW_TIER_NUMBERING as tiersData } from '../testdata/newTierNumbering.js';
import { TIER_DELETE as data } from '../testdata/tierDelete.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { NewTierNumberingPage, type TierRecord } from './NewTierNumberingPage.js';

type TierDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/tierDeleteFixtures.js').test>[2]
>[0];

/**
 * Техник A кейса AA-900701-001: собственная draft-копия "AAT-REAL ECMTCM 1" с тирами "Tier #1",
 * "Tier #3" и созданным кнопкой "+" тиром "Tier #4"; удаление "Tier #4" на экране "Manage tiers".
 */
export class TierDeletePage extends NewTierNumberingPage {
  /**
   * Возвращает имя собственной копии профиля кейса AA-900701 (с меткой прогона).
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
   * Находит пункт 3dot-меню тира по точному тексту.
   * @param tierId Идентификатор тира.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getTierMenuOption(tierId: number, text: string): Locator {
    return this.getTierHeader(tierId)
      .locator('.dropdown-menu li span')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку подтверждения окна "REMOVE TIER".
   * @returns Локатор кнопки "Remove".
   */
  get removeTierConfirmButton(): Locator {
    return this.editorPage
      .locator('.tier-remove-modal .modal-footer button')
      .filter({ hasText: formatExactText(tiersData.menu.remove) });
  }

  /**
   * Preconditions по тирам: на копии остаются "Tier #1" и "Tier #3", кнопкой "+" создаётся
   * "Tier #4", редактор закрывается.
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
    const created = (await this.readProfileTiers()).filter((tier) => !beforeIds.has(tier.id));
    this.createdTierId = created[0]?.id;
    await this.checkDeepEqual(
      created.map((tier) => tier.name),
      [data.testTierName],
      'тир, созданный кнопкой "+"',
    );
    await this.waitFor(this.findTierHeaderByName(data.testTierName));
    await this.closeCaseEditor();
  }

  /**
   * Возвращает id тестового тира, созданного в Preconditions.
   * @returns Идентификатор тира.
   */
  readTestTierId(): number {
    if (this.createdTierId === undefined) throw new Error('Тестовый тир не создан');
    return this.createdTierId;
  }

  /**
   * Сценарий AA-900701-001: тир "Tier #4", удалённый через 3dot на экране "Manage tiers", исчезает
   * из списка тиров.
   * @param fixtures Техник A после Preconditions и текст пункта 4.1.
   */
  static async checkDeletedTierGone({
    tierDeletePage: page,
    expectedResult,
  }: TierDeleteFixtures): Promise<void> {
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

    // Шаг 3: "Manage tiers"; тир "Tier #4" есть в списке.
    const before: TierRecord[] = await page.openManageTiers();
    await page.checkVisibility(page.findTierHeaderByName(data.testTierName));

    // Шаг 4: 3dot тира "Tier #4" → пункт удаления ("Remove" на стенде) → подтверждение.
    await page.hover(page.getTierHeader(tierId));
    await page.click(page.getTierHeader(tierId).locator('a.more-dropdown'));
    await page.click(page.getTierMenuOption(tierId, tiersData.menu.remove));
    await page.waitFor(page.removeTierConfirmButton);
    const removed = page.startEditorApiWait('DELETE', tiersData.api.removeTier);
    await page.click(page.removeTierConfirmButton);
    await removed();

    // 4.1 — тир удалён и не отображается в списке тиров.
    await page.checkElementCount(
      page.editorPage.locator(`#tier_tree_${tierId}`),
      0,
      expectedResult,
    );
    await page.checkElementCount(page.findTierHeaderByName(data.testTierName), 0, expectedResult);
    await page.checkElementCount(page.tierColumns, before.length - 1, expectedResult);
    const after = await page.readProfileTiers();
    await page.checkDeepEqual(
      after.filter((tier) => tier.id === tierId || tier.name === data.testTierName),
      [],
      'удалённый тир в списке тиров профиля',
      expectedResult,
    );
    await page.checkDeepEqual(
      after.filter((tier) => !tier.isDefault).map((tier) => tier.name),
      [...data.keptTiers],
      'кастомные тиры профиля после удаления',
      expectedResult,
    );
  }
}

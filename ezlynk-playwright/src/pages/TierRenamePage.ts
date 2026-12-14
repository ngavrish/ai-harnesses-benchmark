import type { Locator } from '@playwright/test';
import { NEW_TIER_NUMBERING as tiersData } from '../testdata/newTierNumbering.js';
import { TIER_RENAME as data } from '../testdata/tierRename.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { TierDeletePage } from './TierDeletePage.js';

type TierRenameFixtures = Parameters<
  Parameters<typeof import('../testdata/tierRenameFixtures.js').test>[2]
>[0];

/**
 * Техник A кейса AA-900702-001: собственная draft-копия "AAT-REAL ECMTCM 1" с тирами "Tier #1",
 * "Tier #3" и созданными кнопкой "+" тирами "Tier #4", "Tier #5"; переименование тиров на экране
 * "Manage tiers".
 */
export class TierRenamePage extends TierDeletePage {
  /** Id тестовых тиров "Tier #4" и "Tier #5" (удаляются в Cleanup). */
  private testTierIds: number[] = [];

  /**
   * Возвращает имя собственной копии профиля кейса AA-900702 (с меткой прогона).
   * @returns Имя копии.
   */
  protected override get runProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает кастомные тиры копии до создания тестовых тиров.
   * @returns Имена тиров.
   */
  protected override get keptTierNames(): readonly string[] {
    return data.keptTiers;
  }

  /**
   * Находит поле редактирования имени тира в заголовке его столбца.
   * @param tierId Идентификатор тира.
   * @returns Локатор поля имени.
   */
  getTierNameEditor(tierId: number): Locator {
    return this.getTierHeader(tierId).locator('textarea');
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
   * Находит окно ошибки переименования тира ("TIER CAN NOT BE RENAMED").
   * @returns Локатор окна.
   */
  get renameErrorModal(): Locator {
    return this.editorPage.locator('.brand-modal-message').filter({
      has: this.editorPage.locator('.modal-header h4', {
        hasText: formatExactText(data.renameError.title),
      }),
    });
  }

  /**
   * Находит кнопку "OK" окна ошибки переименования тира.
   * @returns Локатор кнопки.
   */
  get renameErrorOkButton(): Locator {
    return this.renameErrorModal
      .locator('.modal-footer button')
      .filter({ hasText: formatExactText(data.renameError.ok) });
  }

  /**
   * Возвращает id тестового тира, созданного в Preconditions.
   * @param index Номер тира в порядке создания: 0 — "Tier #4", 1 — "Tier #5".
   * @returns Идентификатор тира.
   */
  readTestTierIdAt(index: number): number {
    const tierId = this.testTierIds.at(index);
    if (tierId === undefined) throw new Error(`Тестовый тир ${index + 1} не создан`);
    return tierId;
  }

  /**
   * Создаёт тир кнопкой "+" и сверяет его имя в запросе и в списке тиров профиля.
   * @param expectedName Ожидаемое имя нового тира.
   * @returns Идентификатор созданного тира.
   */
  async createTierWithPlus(expectedName: string): Promise<number> {
    const before = new Set((await this.readProfileTiers()).map((tier) => tier.id));
    const added = this.startEditorApiWait('POST', tiersData.api.addTier);
    await this.click(this.addTierButton);
    const request = (await added()).request().postDataJSON() as { name?: string };
    await this.checkEqual(request.name, expectedName, 'имя тира в запросе создания');
    const created = (await this.readProfileTiers()).filter((tier) => !before.has(tier.id));
    await this.checkDeepEqual(
      created.map((tier) => tier.name),
      [expectedName],
      'тир, созданный кнопкой "+"',
    );
    const tierId = created[0]?.id ?? 0;
    this.testTierIds.push(tierId);
    await this.waitFor(this.getTierHeader(tierId));
    return tierId;
  }

  /**
   * Preconditions по тирам: на копии остаются "Tier #1" и "Tier #3", кнопкой "+" создаются
   * "Tier #4" и "Tier #5", редактор закрывается.
   */
  protected override async prepareCaseTiers(): Promise<void> {
    await this.openCaseEditor();
    await this.openEditorMenu();
    await this.trimCaseTiers(await this.openManageTiers());
    for (const name of data.testTierNames) await this.createTierWithPlus(name);
    await this.closeCaseEditor();
  }

  /**
   * Cleanup по тирам: удаляет ("Remove") тестовые тиры, которые ещё видны на открытом экране
   * "Manage tiers" (после переименования это "AA-900702 tier" и "Tier #5").
   */
  async removeTestTiers(): Promise<void> {
    if (!this.isEditorOpen()) return;
    if (await this.renameErrorModal.isVisible()) {
      await this.click(this.renameErrorOkButton);
      await this.waitFor(this.renameErrorModal, 'detached');
    }
    for (const tierId of this.testTierIds) {
      if (await this.getTierHeader(tierId).isVisible()) await this.removeTier(tierId);
    }
    this.testTierIds = [];
  }

  /**
   * Проверяет, открыта ли вкладка ECU Editor.
   * @returns true, если вкладка редактора открыта.
   */
  isEditorOpen(): boolean {
    try {
      return !this.editorPage.isClosed();
    } catch {
      return false;
    }
  }

  /**
   * Открывает 3dot-меню тира: hover заголовка → кнопка 3dot.
   * @param tierId Идентификатор тира.
   */
  async openTierMenu(tierId: number): Promise<void> {
    await this.hover(this.getTierHeader(tierId));
    await this.click(this.getTierHeader(tierId).locator('a.more-dropdown'));
  }

  /**
   * Проверяет, что имя тира открыто для редактирования: поле видно, доступно для ввода и содержит
   * текущее имя тира.
   * @param tierId Идентификатор тира.
   * @param currentName Текущее имя тира.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkTierNameEditable(
    tierId: number,
    currentName: string,
    expectedResult: string,
  ): Promise<void> {
    const editor = this.getTierNameEditor(tierId);
    await this.checkVisibility(editor, expectedResult);
    await this.checkEditable(editor, {}, expectedResult);
    await this.checkValue(editor, formatExactText(currentName), expectedResult);
  }

  /**
   * Сценарий AA-900702-001: тир "Tier #4" переименовывается в "AA-900702 tier", а тиру "Tier #5"
   * то же имя дать нельзя.
   * @param fixtures Техник A после Preconditions и текст пункта 11.1.
   */
  static async checkTierRename({
    tierRenamePage: page,
    expectedResult,
  }: TierRenameFixtures): Promise<void> {
    const firstId = page.readTestTierIdAt(0);
    const secondId = page.readTestTierIdAt(1);
    const [firstName, secondName] = data.testTierNames;

    // Шаг 1: открыть собственный профиль в ECU Editor; 1.1 — профиль открыт в редакторе.
    await page.openCaseEditor();
    await page.checkText(
      page.editorMenuButton,
      formatExactText(data.profileName),
      data.expected.editor,
    );
    await page.checkVisibility(page.editorTreeRoot, data.expected.editor);

    // Шаг 2: кнопка с именем профиля в шапке; 2.1 — меню профиля с опцией "Manage tiers".
    await page.openEditorMenu();
    await page.checkVisibility(page.manageTiersOption, data.expected.menu);

    // Шаг 3: "Manage tiers"; 3.1 — экран тиров открыт.
    const tiers = await page.openManageTiers();
    await page.checkElementCount(page.tierColumns, tiers.length, data.expected.screen);
    await page.checkVisibility(page.addTierButton, data.expected.screen);
    await page.checkText(
      page.getTierName(firstId),
      formatExactText(firstName),
      data.expected.screen,
    );
    await page.checkText(
      page.getTierName(secondId),
      formatExactText(secondName),
      data.expected.screen,
    );

    // Шаг 4: 3dot тира "Tier #4"; 4.1 — меню тира с опцией "Rename".
    await page.openTierMenu(firstId);
    await page.checkVisibility(
      page.getTierMenuOption(firstId, data.menu.rename),
      data.expected.firstMenu,
    );

    // Шаг 5: "Rename"; 5.1 — имя тира доступно для редактирования.
    await page.click(page.getTierMenuOption(firstId, data.menu.rename));
    await page.checkTierNameEditable(firstId, firstName, data.expected.firstEditable);

    // Шаги 6–7: ввести новое имя и нажать Enter.
    await page.fill(page.getTierNameEditor(firstId), data.newTierName);
    const renamed = page.startEditorApiWait('PUT', new RegExp(`^${data.api.renamePath(firstId)}$`));
    await page.press(page.getTierNameEditor(firstId), 'Enter');
    await renamed();

    // 7.1 — у первого тира отображается имя "AA-900702 tier".
    await page.checkElementCount(page.getTierNameEditor(firstId), 0, data.expected.renamed);
    await page.checkText(
      page.getTierName(firstId),
      formatExactText(data.newTierName),
      data.expected.renamed,
    );
    const afterRename = await page.readProfileTiers();
    await page.checkEqual(
      afterRename.find((tier) => tier.id === firstId)?.name,
      data.newTierName,
      'имя первого тира в списке тиров профиля',
      data.expected.renamed,
    );

    // Шаг 8: 3dot тира "Tier #5"; 8.1 — меню тира с опцией "Rename".
    await page.openTierMenu(secondId);
    await page.checkVisibility(
      page.getTierMenuOption(secondId, data.menu.rename),
      data.expected.secondMenu,
    );

    // Шаг 9: "Rename"; 9.1 — имя тира доступно для редактирования.
    await page.click(page.getTierMenuOption(secondId, data.menu.rename));
    await page.checkTierNameEditable(secondId, secondName, data.expected.secondEditable);

    // Шаги 10–11: ввести занятое имя и нажать Enter.
    const renameFilter = { method: 'PUT', pathname: data.api.renamePath(secondId) };
    page.trackRequests(page.editorPage, renameFilter);
    await page.fill(page.getTierNameEditor(secondId), data.newTierName);
    await page.press(page.getTierNameEditor(secondId), 'Enter');
    await page.waitFor(page.renameErrorModal);
    const afterDuplicate = await page.readProfileTiers();

    // 11.1 — занятое имя выбрать невозможно: окно "TIER CAN NOT BE RENAMED", второй тир сохраняет
    // "Tier #5", имя носит только первый.
    await page.checkText(
      page.renameErrorModal.locator('.modal-header h4'),
      formatExactText(data.renameError.title),
      expectedResult,
    );
    await page.checkTextContains(
      page.renameErrorModal.locator('.modal-body'),
      data.renameError.message,
      expectedResult,
    );
    await page.checkElementCount(page.getTierNameEditor(secondId), 0, expectedResult);
    await page.checkText(page.getTierName(secondId), formatExactText(secondName), expectedResult);
    await page.checkElementCount(page.findTierHeaderByName(data.newTierName), 1, expectedResult);
    await page.checkText(
      page.getTierName(firstId),
      formatExactText(data.newTierName),
      expectedResult,
    );
    await page.checkRequestCount(page.editorPage, renameFilter, 0, expectedResult);
    await page.checkEqual(
      afterDuplicate.find((tier) => tier.id === secondId)?.name,
      secondName,
      'имя второго тира в списке тиров профиля',
      expectedResult,
    );
    await page.checkDeepEqual(
      afterDuplicate.filter((tier) => tier.name === data.newTierName).map((tier) => tier.id),
      [firstId],
      'тиры профиля с именем "AA-900702 tier"',
      expectedResult,
    );
  }
}

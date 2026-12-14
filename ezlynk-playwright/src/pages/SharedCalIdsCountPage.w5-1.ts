import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import { SHARED_CAL_IDS_COUNT as data, type ShareItem } from '../testdata/sharedCalIdsCount.w5-1.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.w5.js';

type SharedCalIdsCountFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedCalIdsCountFixtures.w5.js').test>[2]
>[0];

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Вкладка "SHARED BY ME" техника A: две шары технику B через "New share"
 * и счётчик "Shared Cal IDs" записи техника B. Работает только через UI: данные читаются с экрана
 * и из ответов стенда на действия в приложении; Cleanup удаляет только шары этого прогона.
 */
export class SharedCalIdsCountPage extends EcuProfileShareUsesPage {
  /**
   * Находит ячейку "Shared Cal IDs" записи техника B.
   * @returns Локатор ячейки.
   */
  get sharedCalIdsCell(): Locator {
    return this.recipientShareRow.locator('app-table-body-cell', {
      hasText: data.sharedCalIdsCell,
    });
  }

  /**
   * Прокручивает дерево шага "3. SELECT PROFILES", пока бесконечная прокрутка не подгрузит строку:
   * дерево отдаёт строки порциями по алфавиту, и папки/профили других прогонов вытесняют
   * нужный профиль из первой порции.
   * @param row Строка профиля в дереве.
   */
  override async scrollToRow(row: Locator): Promise<void> {
    const rows = this.shareStep.locator('li.ecu-profiles-and-folders-tree__row');
    await test.step(`Прокрутить дерево профилей до строки [локатор=${row}]`, async () => {
      await rows.first().waitFor({ timeout: data.treeLoadTimeoutMs });
      await expect(async () => {
        if ((await row.count()) > 0) return;
        const lastRow = rows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.treeWheelStepPx);
        await expect(row).toHaveCount(1, { timeout: data.treeScrollWaitMs });
      }).toPass({ timeout: data.treeLoadTimeoutMs });
      await row.scrollIntoViewIfNeeded();
    });
  }

  /**
   * Открывает вкладку "SHARED BY ME". На медленном стенде приложение иногда остаётся на заставке
   * после ответа списка шар: тогда вкладка открывается заново, пока не появится "New share".
   */
  override async openSharedByMe(): Promise<void> {
    await test.step(`Открыть вкладку SHARED BY ME [кнопка=${this.newShareButton}]`, () =>
      expect(async () => {
        await super.openSharedByMe();
      }).toPass({ timeout: data.sharedByMeLoadTimeoutMs }));
  }

  /**
   * Создаёт шару технику B через "New share": Email, "Next", Cal ID и профиль, uses, "Share".
   * @param item Cal ID и профиль шары.
   */
  async createShare(item: ShareItem): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    // После первой шары вкладка перерисовывается и может зависнуть на заставке.
    if (!(await this.newShareButton.isVisible())) await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.waitFor(this.wizard);

    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    await this.click(this.getCalIdItem(item.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(item.profileName);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);

    await this.fill(this.usesInput, String(data.uses));
    await this.submitShareWithUses();
    await this.waitFor(this.wizard, 'hidden');
  }

  /**
   * Сценарий AA-900855-001: две шары технику B с uses 5, затем вкладка "SHARED BY ME"
   * и значение "Shared Cal IDs" записи техника B.
   * @param fixtures Вкладка "SHARED BY ME" техника A и текст пункта 3.1.
   */
  static async checkSharedCalIdsCount({
    sharedCalIdsCountPage: page,
    expectedResult,
  }: SharedCalIdsCountFixtures): Promise<void> {
    // Шаги 1–2: шары на "AAT-REAL ECMTCM 1" и "AAT-REAL RAM 4MB".
    for (const item of data.shares) await page.createShare(item);

    // Шаг 3: вкладка "SHARED BY ME", запись техника B.
    await page.openSharedByMe();
    await page.waitFor(page.recipientShareRow);

    await page.checkText(page.sharedCalIdsCell, data.sharedCalIdsText, expectedResult);
  }
}

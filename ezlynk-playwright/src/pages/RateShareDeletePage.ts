import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as newShareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_RESHARE_USES as shareData } from '../testdata/ecuProfileReshareUses.js';
import { RATE_SHARE_DELETE_REVOKE as data } from '../testdata/rateShareDeleteRevoke.js';
import { EcuProfileReshareUsesPage } from './EcuProfileReshareUsesPage.js';
import type { RateShareDeleteRecipient } from './RateShareDeleteRecipient.js';

type RateShareDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/rateShareDeleteRevokeFixtures.js').test>[2]
>[0];

/**
 * Экран шары Cal ID F_SUPERDUTY_1112_67LCA техника B у техника A (кейс AA-900881-001): "Delete share"
 * рейт-тега "Unrated", окно "DELETE SHARE" и восстановление шары визардом "NEW SHARE" в Cleanup.
 */
export class RateShareDeletePage extends EcuProfileReshareUsesPage {
  /** Признак нажатия "Delete" в окне "DELETE SHARE": после него Cleanup проверяет шару. */
  private rateShareDeleted = false;

  /**
   * Находит текст числа профилей в строке рейт-тега "Unrated" ("N profiles" или "No profiles").
   * @returns Локатор текста ячейки профилей.
   */
  get rateProfilesText(): Locator {
    return this.rateRow.locator('app-table-body-cell').nth(1).locator('.truncated-text-inner');
  }

  /**
   * Находит строку профиля дерева "3. SELECT PROFILES": при подгрузке страниц дерева стенд иногда
   * рисует одну и ту же строку дважды, поэтому берётся первая.
   * @param name Имя профиля.
   * @returns Локатор первой строки профиля.
   */
  override getTreeProfile(name: string): Locator {
    return super.getTreeProfile(name).first();
  }

  /**
   * Находит строку папки дерева "3. SELECT PROFILES" (первую, если стенд нарисовал её дважды).
   * @param name Имя папки.
   * @returns Локатор первой строки папки.
   */
  override findDirectTreeFolder(name: string): Locator {
    return super.findDirectTreeFolder(name).first();
  }

  /**
   * Открывает стартовую страницу кейса: "SHARED BY ME" → запись техника B → Cal ID кейса.
   */
  async openCaseStartScreen(): Promise<void> {
    await this.openSharedByMeWithRecord();
    await this.openCalIdShareScreen();
  }

  /**
   * Перезагружает открытый экран шары Cal ID и дожидается его ответа: после удаления шары Cal ID
   * может пропасть из списка техника B, поэтому экран открывается тем же адресом, а не через список.
   */
  async openCalIdShareScreenAgain(): Promise<void> {
    const calIdPath = shareData.api.buildCalIdShare(this.getTechnicianRecord().companyId);
    const screen = this.trackResponse('GET', (url) => url.pathname === calIdPath);
    await test.step(`Открыть заново экран шары Cal ID [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.reload());
    await test.step(`Дождаться экрана шары Cal ID [api=${calIdPath}]`, () => screen);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.waitFor(this.rateProfilesText);
  }

  /**
   * Preconditions техника A и техника B: шара "Unrated" содержит профили Test Data, техник B создал
   * копии, у техника A открыт экран шары Cal ID с записью "Unrated".
   * @param recipient Техник B в отдельной сессии браузера.
   */
  async prepareRateShareDeleteCase(recipient: RateShareDeleteRecipient): Promise<void> {
    await this.prepareReshareCase();
    await recipient.prepareCaseCopies();
    await this.openCaseStartScreen();
    await this.checkText(this.rateProfilesText, data.profilesCountText);
  }

  /**
   * Подгружает строки дерева "3. SELECT PROFILES", пока в нём не появится профиль: стенд отдаёт
   * дерево страницами и догружает следующую при прокрутке к последней строке.
   * @param name Имя профиля.
   * @returns Признак, что профиль есть в дереве.
   */
  async loadTreeProfile(name: string): Promise<boolean> {
    const row = this.getTreeProfile(name);
    const rows = this.shareStep.locator('li.ecu-profiles-and-folders-tree__row._ecu-profile');
    for (let pageIndex = 0; pageIndex < data.treePageLimit; pageIndex += 1) {
      if ((await row.count()) > 0) return true;
      const total = await rows.count();
      if (total === 0) return false;
      const next = this.page
        .waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === newShareData.api.availableProfiles,
          { timeout: data.treePageWaitMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.scrollToRow(rows.nth(total - 1));
      const loaded =
        await test.step(`Дождаться следующей страницы дерева [путь=${newShareData.api.availableProfiles}, профиль=${name}]`, () =>
          next);
      await this.waitFor(this.globalSpinner, 'hidden');
      if (!loaded) break;
    }
    await this.waitFor(this.globalSpinner, 'hidden');
    return (await row.count()) > 0;
  }

  /**
   * Отмечает профиль дерева "3. SELECT PROFILES", подгрузив его страницу. Профиль другого кейса,
   * удалённый со стенда после чтения шары, пропускается; профиль Test Data обязан быть в дереве.
   * @param name Имя профиля.
   */
  override async selectTreeProfile(name: string): Promise<void> {
    if (await this.loadTreeProfile(name)) {
      await super.selectTreeProfile(name);
      return;
    }
    if (shareData.caseProfiles.includes(name))
      throw new Error(`Профиля "${name}" нет в дереве "3. SELECT PROFILES"`);
    test.info().annotations.push({
      type: 'cleanup-note',
      description: `Профиль "${name}" другого кейса уже удалён со стенда и не пересоздаётся в шаре.`,
    });
  }

  /**
   * Cleanup: если шара удалена и профилей в ней не хватает, пересоздаёт её визардом "NEW SHARE"
   * со всеми профилями, запомненными до удаления, и "Add uses:" 0.
   */
  async restoreRateShare(): Promise<void> {
    if (!this.rateShareDeleted) return;
    // Общая шара должна вернуться, даже если стенд сорвал проход визарда: он повторяется.
    for (let attempt = 1; attempt <= data.restoreAttempts; attempt += 1) {
      if ((await this.findMissingProfiles()).length === 0) return;
      try {
        await this.submitReshareWizard();
        return;
      } catch (error) {
        if (attempt === data.restoreAttempts) throw error;
      }
    }
  }

  /**
   * Сценарий AA-900881-001: "Delete share" рейт-тега "Unrated" → "Delete" → у техника B нет профилей
   * "Unrated" из Test Data и их копий.
   * @param fixtures Фикстуры кейса: экран шары техника A, сессия техника B и ожидаемый результат.
   */
  static async checkRateShareDeleted({
    rateShareDeletePage: page,
    rateShareDeleteRecipient: recipient,
    expectedResult,
  }: RateShareDeleteFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Delete share" в записи рейт-тега "Unrated".
    await page.hover(page.rateRow);
    await page.click(page.deleteShareButton);
    await page.checkText(page.confirmModalTitle, shareData.deleteShareModalTitle, expected.modal);

    // Шаг 2: "Delete" в окне "DELETE SHARE".
    const deleted = page.trackResponse(
      'DELETE',
      (url) => url.pathname === shareData.api.deleteShare,
      shareData.operationTimeoutMs,
    );
    page.rateShareDeleted = true;
    await page.click(page.confirmDeleteButton);
    const response =
      await test.step(`Дождаться удаления шары [api=${shareData.api.deleteShare}]`, () => deleted);
    await page.checkEqual(response.ok(), true, 'успешный ответ удаления шары', expected.deleted);
    await page.checkElementCount(page.confirmModal, 0, expected.deleted);
    await page.openCalIdShareScreenAgain();
    await page.checkText(page.rateProfilesText, data.noProfilesText, expected.deleted);
    await page.checkDeepEqual(
      await page.findMissingProfiles(),
      page.readRememberedNames(),
      'профили шары "Unrated" после удаления отсутствуют',
      expected.deleted,
    );

    // Шаг 3: корневая папка Cal ID F_SUPERDUTY_1112_67LCA в сессии техника B.
    const publicRoot = await recipient.openCaseRoot('public');
    for (const name of recipient.revokedNames)
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findRevokedProfiles(publicRoot),
      [],
      'профили "Unrated" и копии на вкладке PUBLIC техника B',
      expected.revoked,
    );
    const draftRoot = await recipient.openCaseRoot('draft');
    for (const name of Object.values(data.copyNames))
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findRevokedProfiles(draftRoot),
      [],
      'копии профиля "AAT-REAL ECMTCM public" на вкладке DRAFT техника B',
      expectedResult,
    );
  }
}

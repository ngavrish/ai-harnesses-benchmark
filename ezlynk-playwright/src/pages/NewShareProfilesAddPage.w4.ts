import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { NEW_SHARE_PROFILES_ADD as data } from '../testdata/newShareProfilesAdd.js';
import { SharedProfilesAddPage } from './SharedProfilesAddPage.w4.js';

type NewShareProfilesAddFixtures = Parameters<
  Parameters<typeof import('../testdata/newShareProfilesAddFixtures.w4.js').test>[2]
>[0];

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string; ecuProfileCount?: number }[] };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Класс иконки свёрнутой папки дерева. */
const COLLAPSED_CLASS = /(^|\s)_collapsed(\s|$)/;

/** Иконка сворачивания собственной строки папки дерева (без иконок вложенных папок). */
const OWN_COLLAPSER_ICON =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line ' +
  '.ecu-profiles-and-folders-tree__collapser-icon';

/** Строки содержимого папки дерева: дочерние строки её собственного блока. */
const OWN_CHILD_ROWS =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__children ' +
  'li.ecu-profiles-and-folders-tree__row';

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
 * Вкладка "SHARED BY ME" техника A: шара Preconditions технику B (4 профиля Cal ID
 * F_SUPERDUTY_1112_67LCA), визард "NEW SHARE" с профилями "AAT-REAL pub 3" и "AAT-REAL pub 4"
 * из вложенных папок "AAT-REAL Target folder" и счётчик "N profiles" записи Cal ID техника B.
 */
export class NewShareProfilesAddPage extends SharedProfilesAddPage {
  /** Число профилей N записи Cal ID кейса у техника B до шага 1. */
  private baselineProfileCount: number | undefined;

  /**
   * Находит счётчик "N profiles" записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  override get profileCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: buildExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит строку папки дерева "3. SELECT PROFILES" по её собственной строке: имя вложенной
   * папки не должно совпадать с папками-предками, которые содержат её строку.
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  findDirectTreeFolder(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._folder:has(> .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line[title="${name}"])`,
    );
  }

  /**
   * Раскрывает свёрнутую папку дерева и дожидается загрузки её содержимого.
   * @param name Имя папки.
   */
  async expandFolderByName(name: string): Promise<void> {
    const folder = this.findDirectTreeFolder(name);
    await this.scrollToRow(folder);
    // Иконка собственной строки папки, а не вложенных папок.
    const icon = folder.locator(OWN_COLLAPSER_ICON);
    // Клик по раскрытой папке свернул бы её: раскрываем только свёрнутую.
    if (COLLAPSED_CLASS.test((await this.getAttribute(icon, 'class')) ?? '')) {
      const loaded = this.startApiWait('POST', shareData.api.availableProfiles);
      await this.click(icon);
      await test.step(`Дождаться содержимого папки [папка=${name}, путь=${shareData.api.availableProfiles}]`, () =>
        loaded);
      await this.waitFor(this.globalSpinner, 'hidden');
    }
    await this.waitFor(folder.locator(OWN_CHILD_ROWS).first());
  }

  /**
   * Отмечает профиль дерева "3. SELECT PROFILES" и проверяет отметку строки.
   * @param name Имя профиля.
   */
  async selectTreeProfile(name: string): Promise<void> {
    const profile = this.getTreeProfile(name);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
  }

  /**
   * Вводит uses во все поля "Add uses:" шага "4. ADD USES" (по строке на рейт-тег профилей).
   */
  async fillAllUses(): Promise<void> {
    await this.waitFor(this.usesInput.first());
    const inputs = await this.usesInput.count();
    for (let index = 0; index < inputs; index += 1)
      await this.fill(this.usesInput.nth(index), String(data.uses));
    await this.checkText(this.activeBreadcrumb, buildExactText(shareData.stepTitles.uses));
  }

  /**
   * Создаёт шару Preconditions: "New share", Email техника B, "Next", Cal ID и 4 профиля корня,
   * uses во всех полях шага "4. ADD USES" и "Share".
   */
  override async createPreconditionShare(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newShareButton);
    await this.waitFor(this.wizardTitle);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    for (const name of data.preconditionProfiles) await this.selectTreeProfile(name);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fillAllUses();
    // Шара может создаться, даже если ответ не дождались: Cleanup должен её удалить.
    this.sharesCreated = true;
    await this.submitShareWithUses();
    await this.checkElementCount(this.wizard, 0);
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает id компании техника B из ответа списка.
   */
  override async openSharedByMeWithRecipient(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы без тела.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    const body = await test.step(`Дождаться списка шар [путь=${data.api.sharedByMe}]`, async () =>
      (await (await listed).json()) as { records?: SharedByMeRecord[] });
    await test.step(`Запомнить запись техника B [техник=${data.recipientForm.name}]`, () => {
      const email = this.recipientEmail.toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (record?.companyId === undefined)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
      this.recipientCompanyId = record.companyId;
    });
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Возвращает число профилей N записи Cal ID кейса у техника B, прочитанное в Preconditions.
   * @returns Число профилей до шага 1.
   */
  get baselineCount(): number {
    if (this.baselineProfileCount === undefined)
      throw new Error('Число профилей техника B не прочитано в Preconditions');
    return this.baselineProfileCount;
  }

  /**
   * Открывает запись техника B, берёт N из ответа списка его шар, дожидается того же N в ячейке
   * UI, проверяемой в 3.1, и возвращается на вкладку "SHARED BY ME".
   */
  async readBaselineCount(): Promise<void> {
    const response = await this.openRecipientShares();
    const body = (await response.json()) as RecipientSharesBody;
    const count = await test.step(`Прочитать число профилей записи [cal_id=${data.calId}]`, () => {
      const record = (body.records ?? []).find((item) => item.name === data.calId);
      if (typeof record?.ecuProfileCount !== 'number')
        throw new Error(`Предусловие не выполнено: у техника B нет шары Cal ID ${data.calId}`);
      return record.ecuProfileCount;
    });
    await this.waitFor(
      this.profileCountCell.filter({ hasText: data.buildProfileCountText(count) }),
    );
    this.baselineProfileCount = count;
    await this.openSharedByMeWithRecipient();
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара 4 профилей
   * с uses 5, чтение N в записи техника B и стартовая вкладка "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await super.prepareRecipientShare(recipientEmail);
    await this.readBaselineCount();
  }

  /**
   * Шаг 3: "Next", Cal ID кейса, профили из вложенных папок "AAT-REAL Target folder",
   * uses во всех полях шага "4. ADD USES" и "Share".
   */
  async submitAddedProfilesShare(): Promise<void> {
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    for (const profile of data.addedProfiles) {
      for (const folder of profile.folders) await this.expandFolderByName(folder);
      await this.selectTreeProfile(profile.name);
    }
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fillAllUses();
    await this.submitShareWithUses();
    await this.checkElementCount(this.wizard, 0);
  }

  /**
   * Открывает запись техника B на вкладке "SHARED BY ME" и дожидается списка его шар.
   * @returns Ответ списка шар техника B.
   */
  async openRecipientShares(): Promise<Response> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    await this.waitFor(this.globalSpinner, 'hidden');
    const loaded = this.startApiWait('GET', path);
    // Строка ищется по Email из окружения, поэтому в названии шага — имя и id техника B.
    await this.performAction(
      `Нажать запись техника B [техник=${data.recipientForm.name}, id=${this.recipientId}]`,
      () => this.recipientNameCell.click(),
      true,
    );
    const response = await test.step(`Дождаться списка шар техника B [путь=${path}]`, () => loaded);
    await this.waitFor(this.globalSpinner, 'hidden');
    return response;
  }

  /**
   * Сценарий AA-900863-001: "New share" открывает визард на шаге "1. CHOOSE TECHNICIAN"; после
   * шары "AAT-REAL pub 3" и "AAT-REAL pub 4" с uses 5 счётчик записи Cal ID техника B — N+2.
   * @param fixtures Вкладка "SHARED BY ME" техника A и текст пункта 3.1.
   */
  static async checkNewShareProfilesAdd({
    newShareProfilesAddPage: page,
    expectedResult,
  }: NewShareProfilesAddFixtures): Promise<void> {
    // N прочитано в Preconditions (API и ячейка UI).
    const before = page.baselineCount;

    // Шаг 1 и 1.1: "New share".
    await page.waitFor(page.globalSpinner, 'hidden');
    await page.click(page.newShareButton);
    await page.checkText(
      page.wizardTitle,
      buildExactText(shareData.wizardTitle),
      data.expected.wizard,
    );
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.technician),
      data.expected.wizard,
    );

    // Шаг 2: Email техника B.
    await page.fillTechnicianEmail(page.recipientEmail);

    // Шаг 3: Cal ID, профили, uses 5 и "Share".
    await page.submitAddedProfilesShare();

    // 3.1: счётчик записи Cal ID техника B — N+2.
    await page.openRecipientShares();
    await page.checkText(
      page.profileCountCell,
      data.buildProfileCountText(before + data.addedProfiles.length),
      expectedResult,
    );
  }
}

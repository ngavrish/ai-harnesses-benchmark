import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARED_PROFILE_TIERS as data } from '../testdata/sharedProfileTiers.js';
import { SharedProfilesAddPage } from './SharedProfilesAddPage.js';

type SharedProfileTiersFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfileTiersFixtures.js').test>[2]
>[0];

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string; ecuProfileCount?: number }[] };

/** Ответ списка "ALREADY SHARED": профили с выбранным тиром и доступными тирами. */
type AlreadySharedBody = {
  ecuProfiles?: {
    name?: string;
    selectedTierId?: number;
    availableTiers?: { id?: number; name?: string }[];
  }[];
};

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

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
 * Вкладка "SHARED BY ME" техника A: шара Preconditions технику B с тирами "Full access"
 * ("AAT-REAL ECMTCM 1") и "Basic access" ("AAT-REAL ECMTCM public"), запись техника B
 * и секция "ALREADY SHARED" окна "My shared ECU profiles"; Cleanup — "Delete shares".
 */
export class SharedProfileTiersPage extends SharedProfilesAddPage {
  /** Тиры профилей из ответа списка "ALREADY SHARED" (имя профиля → имя выбранного тира). */
  private sharedTiers = new Map<string, string>();

  /**
   * Возвращает имя техника B для названий шагов (наследники кейсов подставляют своё).
   * @returns "Name displayed" техника B.
   */
  protected get recipientLabel(): string {
    return data.recipientForm.name;
  }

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
   * Возвращает имя тира профиля из ответа списка "ALREADY SHARED".
   * @param name Имя профиля.
   * @returns Имя выбранного тира или пустая строка, если профиля или тира нет в ответе.
   */
  readSharedTier(name: string): string {
    return this.sharedTiers.get(name) ?? '';
  }

  /**
   * Находит секцию "ALREADY SHARED" окна "My shared ECU profiles".
   * @returns Локатор секции.
   */
  get alreadySharedList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._shared'),
    });
  }

  /**
   * Находит строку профиля в секции "ALREADY SHARED".
   * @param name Имя профиля.
   * @returns Локатор строки.
   */
  findAlreadySharedProfile(name: string): Locator {
    return this.alreadySharedList.locator(`li._ecu-profile[title="${name}"]`);
  }

  /**
   * Находит выбранный тир профиля в секции "ALREADY SHARED".
   * @param name Имя профиля.
   * @returns Локатор текста тира.
   */
  findAlreadySharedTier(name: string): Locator {
    return this.findAlreadySharedProfile(name).locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown-match .content',
    );
  }

  /**
   * Выбирает тир профиля в дропдауне дерева "3. SELECT PROFILES" и ждёт его в контроле.
   * @param name Имя профиля.
   * @param tier Имя тира.
   */
  async selectProfileTier(name: string, tier: string): Promise<void> {
    const control = this.getTierControl(name);
    const options = this.getTierOptions(name);
    await this.scrollToRow(control);
    await this.click(control);
    await this.click(options.filter({ hasText: buildExactText(tier) }));
    await this.checkElementCount(options, 0);
    await this.checkText(control.locator('app-dropdown-match .content'), buildExactText(tier));
  }

  /**
   * Создаёт шару Preconditions: "New share", Email техника B, "Next", Cal ID, профили кейса
   * с выбранными тирами, uses во всех полях шага "4. ADD USES" и "Share".
   */
  override async createPreconditionShare(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newShareButton);
    await this.waitFor(this.wizardTitle);

    // Email техника B и "Next".
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    // Cal ID, профили и их тиры.
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    for (const profile of data.sharedProfiles) {
      const row = this.getTreeProfile(profile.name);
      await this.scrollToRow(row);
      await this.click(this.getTreeCheckbox(row));
      await this.checkClass(row, CHECKED_CLASS);
      await this.selectProfileTier(profile.name, profile.tier);
    }
    await this.submitNextStep('POST', shareData.api.uses);

    // uses в каждом поле "Add uses:" (по строке на рейт-тег выбранных профилей).
    await this.waitFor(this.usesInput.first());
    const inputs = await this.usesInput.count();
    for (let index = 0; index < inputs; index += 1)
      await this.fill(this.usesInput.nth(index), String(data.uses));
    await this.checkText(this.activeBreadcrumb, buildExactText(shareData.stepTitles.uses));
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
    await test.step(`Запомнить запись техника B [техник=${this.recipientLabel}]`, () => {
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
   * Открывает запись техника B (стартовая страница кейса) и ждёт счётчик записи Cal ID кейса.
   */
  async openRecipientCalIds(): Promise<void> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const loaded = this.startApiWait('GET', path);
    // Строка ищется по Email из окружения, поэтому в названии шага — имя и id техника B.
    await this.performAction(
      `Нажать запись техника B [техник=${this.recipientLabel}, id=${this.recipientId}]`,
      () => this.recipientNameCell.click(),
      true,
    );
    const body = await test.step(`Дождаться списка шар техника B [путь=${path}]`, async () =>
      (await (await loaded).json()) as RecipientSharesBody);
    const count = await test.step(`Прочитать число профилей записи [cal_id=${data.calId}]`, () => {
      const record = (body.records ?? []).find((item) => item.name === data.calId);
      if (record?.ecuProfileCount !== data.sharedProfiles.length)
        throw new Error(
          `Предусловие не выполнено: у техника B не ${data.sharedProfiles.length} профиля Cal ID ${data.calId}`,
        );
      return record.ecuProfileCount;
    });
    await this.waitFor(this.profileCountCell.filter({ hasText: `${count} profiles` }));
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара ECMTCM 1
   * ("Full access") и ECMTCM public ("Basic access") с uses 5, стартовая страница — запись
   * техника B на вкладке "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await this.prepareSharedByMe(recipientEmail);
    await this.createPreconditionShare();
    await this.openSharedByMeWithRecipient();
    await this.openRecipientCalIds();
  }

  /**
   * Шаг 1: нажимает "[N] profiles" записи Cal ID и дожидается секции "ALREADY SHARED".
   */
  async openAlreadyShared(): Promise<void> {
    const shared = this.startModalListWait(true);
    const available = this.startModalListWait(false);
    await this.click(this.profileCountCell);
    const body =
      await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}]`, async () => {
        const [response] = await Promise.all([shared, available]);
        return (await response.json()) as AlreadySharedBody;
      });
    for (const profile of body.ecuProfiles ?? []) {
      const tier = profile.availableTiers?.find((item) => item.id === profile.selectedTierId);
      if (profile.name && tier?.name) this.sharedTiers.set(profile.name, tier.name);
    }
    await this.waitFor(this.alreadySharedList);
    for (const profile of data.sharedProfiles)
      await this.waitFor(this.findAlreadySharedProfile(profile.name));
  }

  /**
   * Сценарий AA-900864-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B
   * и тиры профилей секции "ALREADY SHARED" окна "My shared ECU profiles".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" и текст пункта 1.1.
   */
  static async checkSharedProfileTiers({
    sharedProfileTiersPage: page,
    expectedResult,
  }: SharedProfileTiersFixtures): Promise<void> {
    // Шаг 1: окно "My shared ECU profiles", секция "ALREADY SHARED".
    await page.openAlreadyShared();

    // 1.1: тир каждого профиля — выбранный при создании шары (отдельная проверка на профиль).
    const { fullAccessProfile: full, basicAccessProfile: basic } = data;
    await page.checkEqual(
      page.readSharedTier(full.name),
      full.tier,
      `Тир "${full.name}" в API ALREADY SHARED`,
      expectedResult,
    );
    await page.checkEqual(
      page.readSharedTier(basic.name),
      basic.tier,
      `Тир "${basic.name}" в API ALREADY SHARED`,
      expectedResult,
    );
    await page.checkText(
      page.findAlreadySharedTier(full.name),
      buildExactText(full.tier),
      expectedResult,
    );
    await page.checkText(
      page.findAlreadySharedTier(basic.name),
      buildExactText(basic.tier),
      expectedResult,
    );
  }
}

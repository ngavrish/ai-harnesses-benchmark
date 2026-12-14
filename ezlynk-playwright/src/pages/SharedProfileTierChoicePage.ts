import { test, type Locator } from '@playwright/test';
import { SHARED_PROFILE_TIER_CHOICE as data } from '../testdata/sharedProfileTierChoice.js';
import { SharedProfileTiersPage } from './SharedProfileTiersPage.js';

type SharedProfileTierChoiceFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfileTierChoiceFixtures.js').test>[2]
>[0];

/** Тир профиля в ответе списка "ALREADY SHARED". */
type AvailableTier = { id?: number; name?: string };

/** Ответ списка "ALREADY SHARED": профили с id и тирами, доступными для выбора. */
type AlreadySharedBody = {
  ecuProfiles?: { id?: number; name?: string; availableTiers?: AvailableTier[] }[];
};

/** Тир профиля из списка тиров профиля. */
type ProfileTier = { id?: number; name?: string; isDefault?: boolean };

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
 * Вкладка "SHARED BY ME" техника A: шара Preconditions технику B (в ней "AAT-REAL ECMTCM 1"),
 * запись техника B, секция "ALREADY SHARED" окна "My shared ECU profiles" и выбор тира профиля;
 * Cleanup — "Done" без смены тира и "Delete shares".
 * Шара Preconditions (Cal ID F_SUPERDUTY_1112_67LCA, "AAT-REAL ECMTCM 1" и "AAT-REAL ECMTCM public")
 * создаётся унаследованным prepareRecipientShare по данным AA-900864 (SHARED_PROFILE_TIERS).
 */
export class SharedProfileTierChoicePage extends SharedProfileTiersPage {
  /** Кастомные тиры профиля кейса, которые получило окно. */
  private customTiers: string[] = [];

  /** Все тиры профиля кейса, которые получило окно (по умолчанию и кастомные). */
  private windowTiers: string[] = [];

  /** Тир профиля кейса до открытия выбора тира. */
  private initialTier = '';

  /**
   * Возвращает имя техника B кейса AA-900866-001 для названий шагов.
   * @returns "Name displayed" техника B.
   */
  protected override get recipientLabel(): string {
    return data.recipientForm.name;
  }

  /**
   * Находит контрол выбора тира профиля кейса в секции "ALREADY SHARED".
   * @returns Локатор дропдауна тира.
   */
  get tierDropdown(): Locator {
    return this.findAlreadySharedProfile(data.profile).locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown',
    );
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
   * Возвращает кастомные тиры профиля кейса, которые получило окно.
   * @returns Имена кастомных тиров.
   */
  readCustomTiers(): string[] {
    return [...this.customTiers];
  }

  /**
   * Возвращает все тиры профиля кейса, которые получило окно, в алфавитном порядке.
   * @returns Имена тиров через запятую.
   */
  readWindowTiers(): string {
    return [...this.windowTiers].sort().join(', ');
  }

  /**
   * Возвращает число тиров профиля кейса, которые получило окно.
   * @returns Число тиров (по умолчанию и кастомных).
   */
  readWindowTierCount(): number {
    return this.windowTiers.length;
  }

  /**
   * Читает тексты пунктов открытого выбора тира в алфавитном порядке.
   * @returns Имена пунктов через запятую.
   */
  async readTierOptions(): Promise<string> {
    return test.step(`Прочитать пункты выбора тира [профиль=${data.profile}]`, async () =>
      (await this.tierOptions.allTextContents())
        .map((text) => text.trim())
        .sort()
        .join(', '));
  }

  /**
   * Читает id тиров по умолчанию из списка тиров профиля.
   * @param profileId Id профиля кейса.
   * @returns Id тиров с isDefault = true.
   */
  async readDefaultTierIds(profileId: number): Promise<number[]> {
    const path = data.api.buildProfileTiersPath(profileId);
    const tiers = await test.step(`Прочитать тиры профиля [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href);
      if (!response.ok()) throw new Error(`Список тиров профиля не получен: ${response.status()}`);
      return (await response.json()) as ProfileTier[];
    });
    return tiers
      .filter((tier) => tier.isDefault === true && tier.id !== undefined)
      .map((tier) => tier.id as number);
  }

  /**
   * Запоминает тиры профиля кейса из ответа окна и проверяет наличие кастомного тира (Preconditions).
   * @param body Ответ списка "ALREADY SHARED".
   */
  async rememberWindowTiers(body: AlreadySharedBody): Promise<void> {
    const profile = (body.ecuProfiles ?? []).find((item) => item.name === data.profile);
    if (profile?.id === undefined)
      throw new Error(`Предусловие не выполнено: "${data.profile}" нет в секции ALREADY SHARED`);
    const defaultIds = await this.readDefaultTierIds(profile.id);
    const tiers = (profile.availableTiers ?? []).filter((tier) => tier.name?.trim());
    this.windowTiers = tiers.map((tier) => (tier.name ?? '').trim());
    this.customTiers = tiers
      .filter((tier) => tier.id !== undefined && !defaultIds.includes(tier.id))
      .map((tier) => (tier.name ?? '').trim());
    if (this.customTiers.length === 0)
      throw new Error(`Предусловие не выполнено: у профиля "${data.profile}" нет кастомного тира`);
  }

  /**
   * Шаг 1: нажимает "[N] profiles" записи Cal ID, запоминает тиры профиля кейса из ответа окна и
   * открывает выбор тира профиля в секции "ALREADY SHARED".
   */
  async openProfileTierChoice(): Promise<void> {
    const shared = this.startModalListWait(true);
    const available = this.startModalListWait(false);
    await this.click(this.profileCountCell);
    const body =
      await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}]`, async () => {
        const [response] = await Promise.all([shared, available]);
        return (await response.json()) as AlreadySharedBody;
      });
    await this.rememberWindowTiers(body);
    await this.waitFor(this.alreadySharedList);
    await this.waitFor(this.tierDropdown);
    await this.waitFor(this.globalSpinner, 'hidden');
    this.initialTier = (
      (await this.tierDropdown.locator('app-dropdown-match .content').textContent()) ?? ''
    ).trim();
    await this.click(this.tierDropdown);
    await this.waitFor(this.tierOptions.first());
  }

  /**
   * Cleanup: закрывает выбор тира, проверяет, что тир не изменился, и закрывает окно кнопкой "Done".
   */
  async closeWithDone(): Promise<void> {
    if ((await this.profilesModal.count()) === 0) return;
    if ((await this.tierOptions.count()) > 0) {
      // Escape закрывает всё окно, поэтому выбор тира закрывается повторным нажатием на контрол.
      await this.click(this.tierDropdown.locator('app-dropdown-match'));
      await this.checkElementCount(this.tierOptions, 0);
    }
    if (this.initialTier)
      await this.checkText(
        this.tierDropdown.locator('app-dropdown-match .content'),
        buildExactText(this.initialTier),
      );
    // Без изменений "Done" не сохраняет шару, а только перечитывает список шар техника B.
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const reloaded = this.startApiWait('GET', path);
    await this.click(this.doneButton);
    await test.step(`Дождаться списка шар техника B [путь=${path}]`, () => reloaded);
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Сценарий AA-900866-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B
   * и пункты выбора тира профиля "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" и текст пункта 1.1.
   */
  static async checkSharedProfileTierChoice({
    sharedProfileTierChoicePage: page,
    expectedResult,
  }: SharedProfileTierChoiceFixtures): Promise<void> {
    // Шаг 1: выбор тира профиля "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED".
    await page.openProfileTierChoice();

    // 1.1: тиры по умолчанию и каждый кастомный тир профиля — отдельными проверками.
    await page.checkElementCount(page.findTierOption(data.basicTier), 1, expectedResult);
    await page.checkElementCount(page.findTierOption(data.fullTier), 1, expectedResult);
    for (const tier of page.readCustomTiers())
      await page.checkElementCount(page.findTierOption(tier), 1, expectedResult);
    // Набор пунктов = тиры, которые получило окно: число ждётся с повтором, затем сравниваются имена.
    await page.checkElementCount(page.tierOptions, page.readWindowTierCount(), expectedResult);
    await page.checkEqual(
      await page.readTierOptions(),
      page.readWindowTiers(),
      `Пункты выбора тира "${data.profile}" = тиры профиля в окне`,
      expectedResult,
    );
  }
}

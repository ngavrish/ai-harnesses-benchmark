import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARED_PROFILE_DEFAULT_TIER as data } from '../testdata/sharedProfileDefaultTier.js';
import { SHARED_PROFILES_ADD as addData } from '../testdata/sharedProfilesAdd.js';
import { SharedProfilesAddPage } from './SharedProfilesAddPage.w3.js';

/** Наибольшее число порций секции "AVAILABLE FOR SHARING". */
const AVAILABLE_PORTIONS = 10;
/** Прокрутка колёсиком над последней строкой секции. */
const AVAILABLE_WHEEL_PX = 2000;
/** Сколько ждать ответ следующей порции секции, мс. */
const AVAILABLE_PORTION_WAIT_MS = 30000;

type SharedProfileDefaultTierFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfileDefaultTierFixtures.js').test>[2]
>[0];

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string; ecuProfileCount?: number }[] };

/** Ответ списка "AVAILABLE FOR SHARING": профили, доступные для шаринга. */
type AvailableBody = { ecuProfiles?: { name?: string }[] };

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
 * и "AAT-REAL ECMTCM public"), запись техника B и секция "AVAILABLE FOR SHARING" окна
 * "My shared ECU profiles"; Cleanup — "Delete shares".
 */
export class SharedProfileDefaultTierPage extends SharedProfilesAddPage {
  /** Имена профилей секции "AVAILABLE FOR SHARING" из ответа стенда в порядке списка. */
  private availableNames: string[] = [];

  /**
   * Возвращает имя техника B кейса для названий шагов.
   * @returns "Name displayed" техника B.
   */
  protected get recipientLabel(): string {
    return data.recipientForm.name;
  }

  /**
   * Находит строку профиля в секции "AVAILABLE FOR SHARING".
   * @param name Имя профиля.
   * @returns Локатор строки (все строки профилей с этим именем).
   */
  findAvailableProfile(name: string): Locator {
    return this.availableForSharingList.locator(`li._ecu-profile[title="${name}"]`);
  }

  /**
   * Находит выбранный тир профиля в секции "AVAILABLE FOR SHARING".
   * @param name Имя профиля.
   * @param occurrence Порядковый номер строки среди профилей с тем же именем, начиная с 0.
   * @returns Локатор текста тира.
   */
  findAvailableTier(name: string, occurrence = 0): Locator {
    return this.findAvailableProfile(name)
      .nth(occurrence)
      .locator('app-ecu-profile-tiers-list-for-sharing app-dropdown-match .content');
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
      // Шару Preconditions создаёт унаследованный createPreconditionShare по данным AA-900862.
      const expected = addData.preconditionProfiles.length;
      if (record?.ecuProfileCount !== expected)
        throw new Error(
          `Предусловие не выполнено: у техника B не ${expected} профиля Cal ID ${data.calId}`,
        );
      return record.ecuProfileCount;
    });
    await this.waitFor(
      this.profileCountCell.filter({ hasText: addData.buildProfileCountText(count) }),
    );
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара ECMTCM 1
   * и ECMTCM public с uses 5, стартовая страница — запись техника B на вкладке "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await this.prepareSharedByMe(recipientEmail);
    await this.createPreconditionShare();
    await this.openSharedByMeWithRecipient();
    await this.openRecipientCalIds();
  }

  /**
   * Шаг 1: нажимает "[N] profiles" записи Cal ID, читает имена профилей секции
   * "AVAILABLE FOR SHARING" из ответа стенда и дожидается их строк в окне.
   */
  async openAvailableForSharing(): Promise<void> {
    // Одна прокрутка иногда запрашивает сразу две порции (skip=N и skip=N+30): ожидание одного ответа
    // теряло вторую. Поэтому собираем все ответы секции по их skip, пока окно открыто.
    const portions = new Map<number, NonNullable<AvailableBody['ecuProfiles']>>();
    /**
     * Запоминает порцию секции "AVAILABLE FOR SHARING" из ответа стенда.
     * @param response Ответ страницы.
     */
    const collectPortion = async (response: Response) => {
      if (
        !this.isApiResponse(response, 'POST', addData.api.sharedByMeProfiles) ||
        this.readIsShared(response) !== false
      )
        return;
      const request = JSON.parse(response.request().postData() ?? '{}') as {
        paging?: { skip?: number };
      };
      const body = (await response.json().catch(() => ({}))) as AvailableBody;
      portions.set(request.paging?.skip ?? 0, body.ecuProfiles ?? []);
    };
    /**
     * Читает профили всех собранных порций по порядку skip.
     * @returns Профили секции.
     */
    const readProfiles = () =>
      [...portions.entries()].sort(([a], [b]) => a - b).flatMap(([, items]) => items);
    this.page.on('response', collectPortion);
    try {
      const shared = this.startModalListWait(true);
      const available = this.startModalListWait(false);
      await this.click(this.profileCountCell);
      await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}]`, () =>
        Promise.all([shared, available]));
      // Секция грузится порциями: профили других прогонов ("AA-…" по имени раньше "AAT-REAL …")
      // вытесняют засеянный профиль из первой порции — догружаем прокруткой секции.
      for (let portion = 1; portion < AVAILABLE_PORTIONS; portion += 1) {
        await expect
          .poll(() => portions.size, { timeout: AVAILABLE_PORTION_WAIT_MS })
          .toBeGreaterThan(0);
        if (readProfiles().some((item) => item.name === data.availableProfile)) break;
        const lastSkip = Math.max(...portions.keys());
        if ((portions.get(lastSkip)?.length ?? 0) === 0) break;
        const loaded = portions.size;
        await this.waitFor(this.availableForSharingList);
        await this.performAction(
          `Прокрутить секцию AVAILABLE FOR SHARING до следующей порции [профилей=${readProfiles().length}]`,
          async () => {
            const last = this.availableForSharingList.locator('li').last();
            await last.scrollIntoViewIfNeeded();
            await last.hover();
            await this.page.mouse.wheel(0, AVAILABLE_WHEEL_PX);
          },
          true,
        );
        // Новой порции может не быть (конец списка): тогда следующий круг выйдет по пустой порции.
        const isLoaded = await expect
          .poll(() => portions.size, { timeout: AVAILABLE_PORTION_WAIT_MS })
          .toBeGreaterThan(loaded)
          .then(
            () => true,
            () => false,
          );
        if (!isLoaded) break;
      }
    } finally {
      this.page.off('response', collectPortion);
    }
    const profiles = readProfiles();
    await test.step(`Прочитать профили AVAILABLE FOR SHARING [профиль=${data.availableProfile}]`, () => {
      // Только общие данные стенда: профили параллельных прогонов создаются и удаляются во время теста.
      this.availableNames = profiles
        .map((profile) => profile.name)
        .filter((name): name is string => Boolean(name) && data.isStandProfile(name ?? ''));
      if (!this.availableNames.includes(data.availableProfile))
        throw new Error(
          `Предусловие не выполнено: "${data.availableProfile}" нет в секции AVAILABLE FOR SHARING ` +
            `[загружено ${profiles.length} профилей]`,
        );
    });
    await this.waitFor(this.profilesModal);
    await this.waitFor(this.availableForSharingList);
    // Каждая строка профиля стенда из ответа показана в секции: иначе часть строк осталась бы без проверки.
    const counts = new Map<string, number>();
    for (const name of this.availableNames) counts.set(name, (counts.get(name) ?? 0) + 1);
    for (const [name, count] of counts)
      await this.checkElementCount(this.findAvailableProfile(name), count);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * 1.1: проверяет тир "Full access" у каждого профиля секции "AVAILABLE FOR SHARING"
   * отдельной проверкой на профиль.
   * @param expectedResult Текст пункта 1.1 Expected results.
   */
  async checkAvailableTiers(expectedResult: string): Promise<void> {
    const seen = new Map<string, number>();
    for (const name of this.availableNames) {
      const occurrence = seen.get(name) ?? 0;
      seen.set(name, occurrence + 1);
      await this.checkText(
        this.findAvailableTier(name, occurrence),
        buildExactText(data.defaultTier),
        expectedResult,
      );
    }
  }

  /**
   * Сценарий AA-900865-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B
   * и тир по умолчанию каждого профиля секции "AVAILABLE FOR SHARING" окна "My shared ECU profiles".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" и текст пункта 1.1.
   */
  static async checkSharedProfileDefaultTier({
    sharedProfileDefaultTierPage: page,
    expectedResult,
  }: SharedProfileDefaultTierFixtures): Promise<void> {
    // Шаг 1: окно "My shared ECU profiles", секция "AVAILABLE FOR SHARING".
    await page.openAvailableForSharing();

    // 1.1: тир "Full access" у каждого доступного профиля (отдельная проверка на профиль).
    await page.checkAvailableTiers(expectedResult);
  }
}

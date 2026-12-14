import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARED_PROFILES_ADD as data } from '../testdata/sharedProfilesAdd.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.w3.js';

type SharedProfilesAddFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfilesAddFixtures.w3.js').test>[2]
>[0];

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string; ecuProfileCount?: number }[] };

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
 * Вкладка "SHARED BY ME" техника A: шара Preconditions технику B через "New share", запись техника B,
 * окно "My shared ECU profiles" Cal ID F_SUPERDUTY_1112_67LCA и счётчик "N profiles";
 * Cleanup — "Delete shares".
 */
export class SharedProfilesAddPage extends EcuProfileShareUsesPage {
  /** Id компании техника B из ответа списка "SHARED BY ME". */
  protected recipientCompanyId: number | undefined;

  /**
   * Возвращает id компании техника B, прочитанный в Preconditions.
   * @returns Id компании техника B.
   */
  get recipientId(): number {
    if (this.recipientCompanyId === undefined)
      throw new Error('Запись техника B не прочитана в Preconditions');
    return this.recipientCompanyId;
  }

  /**
   * Находит кликабельную ячейку имени в строке техника B вкладки "SHARED BY ME".
   * @returns Локатор ячейки.
   */
  get recipientNameCell(): Locator {
    return this.recipientShareRow.locator('app-table-body-cell.pointer').first();
  }

  /**
   * Находит счётчик "N profiles" записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  get profileCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: buildExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит окно "My shared ECU profiles".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "My shared ECU profiles".
   * @returns Локатор заголовка.
   */
  get profilesModalTitle(): Locator {
    return this.profilesModal.locator('app-modal-title .title');
  }

  /**
   * Находит список "AVAILABLE FOR SHARING" окна.
   * @returns Локатор списка.
   */
  get availableForSharingList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._to-share'),
    });
  }

  /**
   * Находит кнопку "Done" окна.
   * @returns Локатор кнопки.
   */
  get doneButton(): Locator {
    return this.profilesModal.locator('app-button.done-button');
  }

  /**
   * Находит кнопку "Share" профиля в секции "AVAILABLE FOR SHARING".
   * @param name Имя профиля.
   * @returns Локатор кнопки.
   */
  findAvailableShareButton(name: string): Locator {
    return this.availableForSharingList.locator(
      `li._ecu-profile[title="${name}"] .share-ecu-profiles-and-folders-tree__share-button._to-share`,
    );
  }

  /**
   * Находит кнопку профиля окна, переключённую в состояние "Unshare" (профиль отмечен к шарингу).
   * @param name Имя профиля.
   * @returns Локатор кнопки.
   */
  findToggledShareButton(name: string): Locator {
    return this.profilesModal.locator(
      `li._ecu-profile[title="${name}"] .share-ecu-profiles-and-folders-tree__share-button._to-unshare`,
    );
  }

  /**
   * Создаёт шару Preconditions: "New share", Email техника B, "Next", Cal ID и профили,
   * uses во всех полях шага "4. ADD USES" и "Share".
   */
  async createPreconditionShare(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newShareButton);
    await this.waitFor(this.wizardTitle);

    // Email техника B и "Next".
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    // Cal ID и оба профиля.
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    for (const name of data.preconditionProfiles) {
      const profile = this.getTreeProfile(name);
      await this.scrollToRow(profile);
      await this.click(this.getTreeCheckbox(profile));
      await this.checkClass(profile, CHECKED_CLASS);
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
  async openSharedByMeWithRecipient(): Promise<void> {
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
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара ECMTCM 1
   * и ECMTCM public с uses 5, стартовая вкладка "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await this.prepareSharedByMe(recipientEmail);
    await this.createPreconditionShare();
    await this.openSharedByMeWithRecipient();
  }

  /**
   * Шаг 1: нажимает имя техника B и читает число профилей записи Cal ID кейса из ответа списка шар.
   * @returns Число профилей N до шаринга из окна.
   */
  async openRecipientRecord(): Promise<number> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const loaded = this.startApiWait('GET', path);
    // Строка ищется по Email из окружения, поэтому в названии шага — имя и id техника B.
    await this.performAction(
      `Нажать запись техника B [техник=${data.recipientForm.name}, id=${this.recipientId}]`,
      () => this.recipientNameCell.click(),
      true,
    );
    const body = await test.step(`Дождаться списка шар техника B [путь=${path}]`, async () =>
      (await (await loaded).json()) as RecipientSharesBody);
    const count = await test.step(`Прочитать число профилей записи [cal_id=${data.calId}]`, () => {
      const record = (body.records ?? []).find((item) => item.name === data.calId);
      if (typeof record?.ecuProfileCount !== 'number')
        throw new Error(`Предусловие не выполнено: у техника B нет шары Cal ID ${data.calId}`);
      return record.ecuProfileCount;
    });
    // N из API подтверждается на той же ячейке UI, что проверяется в 4.1.
    await this.waitFor(
      this.profileCountCell.filter({ hasText: data.buildProfileCountText(count) }),
    );
    await this.waitFor(this.globalSpinner, 'hidden');
    return count;
  }

  /**
   * Читает признак isShared из тела запроса списка окна.
   * @param response Ответ стенда.
   * @returns Значение isShared или undefined, если тело не JSON или признака нет.
   */
  readIsShared(response: Response): boolean | undefined {
    try {
      const body = response.request().postDataJSON() as { isShared?: unknown } | null;
      return typeof body?.isShared === 'boolean' ? body.isShared : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Ставит ожидание ответа списка окна "My shared ECU profiles" с нужным признаком isShared.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Ожидание ответа.
   */
  startModalListWait(isShared: boolean): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        this.isApiResponse(response, 'POST', data.api.sharedByMeProfiles) &&
        this.readIsShared(response) === isShared,
      { timeout: shareData.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Шаг 2: нажимает "[N] profiles" записи Cal ID и дожидается обоих списков окна.
   */
  async openProfilesModal(): Promise<void> {
    const shared = this.startModalListWait(true);
    const available = this.startModalListWait(false);
    await this.click(this.profileCountCell);
    await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}]`, () =>
      Promise.all([shared, available]));
    await this.waitFor(this.profilesModal);
  }

  /**
   * Шаг 3: нажимает "Share" у профиля секции "AVAILABLE FOR SHARING" и ждёт переключения кнопки.
   * @param name Имя профиля.
   */
  async selectAvailableProfile(name: string): Promise<void> {
    await this.loadLazyListRow(this.availableForSharingList, this.findAvailableShareButton(name));
    await this.click(this.findAvailableShareButton(name));
    await this.waitFor(this.findToggledShareButton(name));
  }

  /**
   * Шаг 4: нажимает "Done" и дожидается сохранения шары, перезагрузки списка шар и закрытия окна.
   */
  async submitDone(): Promise<void> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const saved = this.startApiWait('PUT', data.api.share);
    const reloaded = this.startApiWait('GET', path);
    await this.click(this.doneButton);
    await test.step(`Дождаться сохранения шары [путь=${data.api.share}]`, () => saved);
    await test.step(`Дождаться списка шар техника B [путь=${path}]`, () => reloaded);
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Сценарий AA-900862-001: запись техника B, окно "My shared ECU profiles" Cal ID
   * F_SUPERDUTY_1112_67LCA, "Share" у "AAT-REAL ECM only" и "AAT-REAL pub 5", "Done"
   * и счётчик "N profiles" записи Cal ID.
   * @param fixtures Вкладка "SHARED BY ME" техника A и текст пункта 4.1.
   */
  static async checkSharedProfilesAdd({
    sharedProfilesAddPage: page,
    expectedResult,
  }: SharedProfilesAddFixtures): Promise<void> {
    // Шаг 1: запись техника B; N читается до шаринга из окна.
    const before = await page.openRecipientRecord();

    // Шаг 2 и 2.1: окно "My shared ECU profiles".
    await page.openProfilesModal();
    await page.checkText(page.profilesModalTitle, data.modalTitle, data.expected.modal);

    // Шаг 3: "Share" у профилей секции "AVAILABLE FOR SHARING".
    for (const name of data.addedProfiles) await page.selectAvailableProfile(name);

    // Шаг 4 и 4.1: "Done"; счётчик записи Cal ID — N+2.
    await page.submitDone();
    await page.checkText(
      page.profileCountCell,
      data.buildProfileCountText(before + data.addedProfiles.length),
      expectedResult,
    );
  }
}

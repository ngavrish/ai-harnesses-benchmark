import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w7.js';
import { ECU_PROFILE_SHARE_USES as data } from '../testdata/ecuProfileShareUses.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w7.js';

type ShareUsesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileShareUsesFixtures.w7.js').test>[2]
>[0];

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Собирает значения полей uses (имя содержит "uses" или равно "count") из тела запроса на любой глубине.
 * @param value Тело запроса или его часть.
 * @returns Найденные значения uses.
 */
function collectUses(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(collectUses);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) =>
    /uses|^count$/i.test(key) && typeof item === 'number' ? [item] : collectUses(item),
  );
}

/**
 * Описывает структуру тела запроса без строковых значений (адресов) для сообщения проверки.
 * @param value Тело запроса.
 * @returns JSON со скрытыми строками.
 */
function formatBodyShape(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (typeof item === 'string' ? '*' : item));
}

/**
 * Вкладка "SHARED BY ME" страницы "Sharing To Techs" техника A и визард "NEW SHARE",
 * открытый кнопкой "New share"; Cleanup — "Delete shares" в записи техника B.
 */
export class EcuProfileShareUsesPage extends EcuProfileNewSharePage {
  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: data.newShareButtonText });
  }

  /**
   * Находит строку техника B на вкладке "SHARED BY ME" по тексту ячейки Email.
   * @returns Локатор строки таблицы.
   */
  override get recipientShareRow(): Locator {
    const email = this.recipientEmail;
    // Видимый Email может быть обрезан многоточием; полный адрес — в тексте или в атрибуте title.
    const byTitle = this.page.locator(
      `.technician-email[title="${email}" i], .technician-email [title="${email}" i]`,
    );
    const byText = this.page.locator('.technician-email', {
      hasText: new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    });
    return this.page.locator('app-table-body-row').filter({ has: byTitle.or(byText) });
  }

  /**
   * Находит поле "Add uses:" шага "4. ADD USES" (один выбранный профиль — одна строка рейт-тега).
   * @returns Локатор поля ввода.
   */
  get usesInput(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Открывает вкладку "SHARED BY ME" и дожидается списка шар и ухода глобального спиннера.
   */
  async openSharedByMe(): Promise<void> {
    const listed = this.startApiWait('GET', shareData.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    await test.step(`Дождаться списка шар [путь=${shareData.api.sharedByMe}]`, () => listed);
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Preconditions на стороне техника A: вход, удаление шар технику B, стартовая вкладка "SHARED BY ME".
   * @param recipientEmail Email подготовленного техника B.
   */
  async prepareSharedByMe(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    // Шар техника A для техника B быть не должно: остатки прервавшегося прогона удаляются.
    this.sharesCreated = true;
    await this.deleteRecipientShares();
    await this.openSharedByMe();
  }

  /**
   * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
   */
  async cleanUpShares(): Promise<void> {
    if (!this.loggedIn) return;
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы без тела.
    await this.openRoute(data.routes.customers);
    await this.deleteRecipientShares();
  }

  /**
   * Шаги 2–4: Email техника B, "Next", Cal ID и профиль кейса, переход на шаг "4. ADD USES".
   */
  async selectShareItems(): Promise<void> {
    // Шаг 2: Email техника B.
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));

    // Шаг 3: "Next".
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    // Шаг 4: Cal ID и профиль; "Next" ведёт на шаг "4. ADD USES" с полем uses.
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.profileName);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
  }

  /**
   * Шаг 6: нажимает "Share" и дожидается успешного ответа создания шары.
   * @returns Ответ создания шары.
   */
  async submitShareWithUses(): Promise<Response> {
    const shared = this.startApiWait('POST', shareData.api.share);
    await this.submitShare();
    const response = await test.step(`Дождаться создания шары [путь=${shareData.api.share}]`, () =>
      shared);
    this.sharesCreated = true;
    return response;
  }

  /**
   * Сценарий AA-900854-001: "New share" на вкладке "SHARED BY ME", шара профиля технику B
   * с uses 5 и запись техника B в "SHARED BY ME" сразу после "Share".
   * @param fixtures Вкладка "SHARED BY ME" техника A и текст пункта 6.1.
   */
  static async checkShareWithUsesListed({
    shareUsesPage: page,
    expectedResult,
  }: ShareUsesFixtures): Promise<void> {
    const { expected } = data;
    // Шаг 1: "New share".
    await page.waitFor(page.globalSpinner, 'hidden');
    await page.click(page.newShareButton);
    await page.checkText(page.wizardTitle, buildExactText(shareData.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.technician),
      expected.wizard,
    );

    // Шаги 2–4.
    await page.selectShareItems();

    // Шаг 5: uses 5.
    await page.fill(page.usesInput, String(data.uses));

    // Шаг 6: "Share" на шаге "4. ADD USES".
    await page.checkText(page.activeBreadcrumb, buildExactText(shareData.stepTitles.uses));
    const response = await page.submitShareWithUses();
    const body: unknown = response.request().postDataJSON();
    await page.checkContains(
      collectUses(body),
      data.uses,
      `uses в запросе создания шары ${formatBodyShape(body)}`,
      expected.shareCreated,
    );
    await page.checkElementCount(page.wizard, 0, expected.shareCreated);
    await page.checkVisibility(page.recipientShareRow, expected.shareCreated);
    await page.checkTextContains(page.recipientShareRow, data.sharedCalIdsText, expectedResult);
  }
}

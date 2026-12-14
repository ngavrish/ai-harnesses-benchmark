import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SHARE_DELETE } from '../testdata/ecuProfileShareDelete.js';
import { SHARING_TAB_UNSHARE_REVOKE as data } from '../testdata/sharingTabUnshareRevoke.js';
import { ProfileUnshareRevokePage } from './ProfileUnshareRevokePage.js';
import type { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.js';

type SharingTabUnshareFixtures = Parameters<
  Parameters<typeof import('../testdata/sharingTabUnshareRevokeFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Формирует регулярное выражение текста вкладки "TECH-TO-TECH SHARING (N)".
 * @param count Число записей шары профиля.
 * @returns Регулярное выражение полного совпадения.
 */
function buildSharingTabText(count: number): RegExp {
  return new RegExp(`^\\s*TECH-TO-TECH SHARING \\(${count}\\)\\s*$`, 'i');
}

/**
 * Вкладка "TECH-TO-TECH SHARING" профиля "AAT-REAL ECMTCM 1" техника A (кейс AA-900887-001): "Unshare"
 * в записи техника B и "Stop sharing" в окне "STOP SHARING ECU PROFILE". Подготовка шары, копии
 * техника B и Cleanup (восстановление шары с вкладки "INFO") — из AA-900884-001.
 */
export class SharingTabUnshareRevokePage extends ProfileUnshareRevokePage {
  /** Идентификатор профиля "AAT-REAL ECMTCM 1" техника A. */
  private sharedProfileId: number | undefined;

  /** Число записей вкладки "TECH-TO-TECH SHARING" до шага 1. */
  private sharingCountBefore = 0;

  /**
   * Находит активную вкладку страницы профиля.
   * @returns Локатор активной вкладки.
   */
  get profileActiveTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит записи шары профиля на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строк шары.
   */
  get shareRows(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row');
  }

  /**
   * Находит запись техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строки техника B.
   */
  get recipientRow(): Locator {
    return this.shareRows.filter({
      has: this.page.locator('.company-name', { hasText: buildExactText(data.recipientName) }),
    });
  }

  /**
   * Находит кнопку "Unshare" в записи техника B.
   * @returns Локатор кнопки-ссылки.
   */
  get unshareButton(): Locator {
    return this.recipientRow.locator('app-list-cell.unshare-button > div.g-button-link');
  }

  /**
   * Находит окно "STOP SHARING ECU PROFILE" (хост app-confirm-modal не имеет размеров).
   * @returns Локатор содержимого окна подтверждения.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "STOP SHARING ECU PROFILE".
   * @returns Локатор заголовка.
   */
  get stopSharingTitle(): Locator {
    return this.stopSharingModal.locator('.title-content .title');
  }

  /**
   * Находит кнопку "Stop sharing" окна подтверждения.
   * @returns Локатор кнопки.
   */
  get stopSharingButton(): Locator {
    return this.stopSharingModal
      .locator('app-button')
      .filter({ hasText: data.stopSharingModal.confirm });
  }

  /**
   * Возвращает идентификатор профиля, найденный при подготовке.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  getSharedProfileId(): number {
    if (this.sharedProfileId === undefined) throw new Error('Профиль кейса не найден');
    return this.sharedProfileId;
  }

  /**
   * Открывает вкладку "TECH-TO-TECH SHARING" профиля и ждёт её заголовка с числом записей.
   * @returns Число записей шары из текста вкладки.
   */
  async openSharingTab(): Promise<number> {
    await this.openRoute(data.buildSharingRoute(this.getSharedProfileId()));
    await this.checkText(this.profileActiveTab, data.sharingTabText);
    await this.checkTitle(this.page, new RegExp(`^${data.sharedProfile.name} - `));
    await this.waitFor(this.globalSpinner, 'hidden');
    const text = await test.step(`Прочитать текст вкладки [локатор=${this.profileActiveTab}]`, () =>
      this.profileActiveTab.innerText());
    return Number(data.sharingTabText.exec(text)?.[1]);
  }

  /**
   * Нажимает "Stop sharing" и дожидается ответа отмены шары. Если стенд не успел ответить и приложение
   * показало окно "REQUEST NOT COMPLETED", окно закрывается "OK", вкладка перезагружается и, если запись
   * техника B осталась, "Unshare" → "Stop sharing" повторяются.
   * @param expectedResult Пункт Expected results для проверки ответа стенда.
   */
  async submitStopSharing(expectedResult: string): Promise<void> {
    const path = data.buildSharesApi(this.getSharedProfileId());
    for (let attempt = 1; ; attempt++) {
      const deleted = this.trackSlowResponse('DELETE', (requestPath) => requestPath === path);
      await this.click(this.stopSharingButton);
      const response =
        await test.step(`Дождаться отмены шары [путь=${path}, попытка=${attempt}]`, () =>
          Promise.race([
            deleted,
            this.infoModalTitle
              .first()
              .waitFor({ timeout: ECU_PROFILE_SHARE_DELETE.operationTimeoutMs })
              .then(() => undefined),
          ]));
      if (response) {
        await this.checkEqual(response.ok(), true, 'успешный ответ отмены шары', expectedResult);
        return;
      }
      if (attempt >= data.stopSharingAttempts)
        throw new Error(`Стенд не ответил на отмену шары за ${attempt} попытки`);
      await this.click(this.getModalButton('app-info-modal', 'OK').first());
      await this.waitFor(this.infoModalContent.first(), 'detached');
      await this.openSharingTab();
      const stillShared =
        await test.step(`Проверить запись техника B [попытка=${attempt}]`, async () =>
          (await this.recipientRow.count()) > 0);
      // Стенд завершил отмену шары после тайм-аута приложения.
      if (!stillShared) return;
      await this.hover(this.recipientRow);
      await this.click(this.unshareButton);
      await this.waitFor(this.stopSharingModal);
    }
  }

  /**
   * Preconditions кейса: вход техника A, шара "AAT-REAL ECMTCM 1" технику B (создаётся, если её нет),
   * public- и draft-копии техника B; стартовая страница — вкладка "TECH-TO-TECH SHARING" профиля
   * с одной записью техника B.
   * @param recipient Техник B в отдельной сессии браузера.
   */
  async prepareSharingTabCase(recipient: ProfileUnshareRecipientTechnician): Promise<void> {
    this.recipientEmail = ECU_PROFILE_SHARE_DELETE.readEnv('TECH_B_EMAIL');
    await this.logIn();
    this.loggedIn = true;
    if (!(await this.openSharedProfilesModal())) await this.submitProfileShareFromInfo();
    await recipient.prepareCaseCopies();
    this.sharedProfileId = await this.findRootProfileId('public', data.sharedProfile.name);
    await this.openSharingTab();
    await this.waitFor(this.recipientRow.first());
    await this.checkElementCount(this.recipientRow, 1);
    this.sharingCountBefore = await this.openSharingTab();
    await this.checkElementCount(this.shareRows, this.sharingCountBefore);
    await this.checkElementCount(this.recipientRow, 1);
  }

  /**
   * Шаги 1–3 кейса AA-900887-001: "Unshare" в записи техника B, "Stop sharing" и поиск профиля и копий
   * в корневой папке Cal ID техника B.
   * @param fixtures Фикстуры кейса: вкладка техника A и сессия техника B.
   */
  static async checkSharingTabUnshareRevoked({
    sharingTabUnsharePage: page,
    sharingTabUnshareRecipient: recipient,
    expectedResult,
  }: SharingTabUnshareFixtures): Promise<void> {
    const { expected } = data;
    const countAfter = page.sharingCountBefore - 1;

    // Шаг 1: "Unshare" в записи техника B.
    await page.hover(page.recipientRow);
    await page.click(page.unshareButton);
    await page.checkVisibility(page.stopSharingModal, expected.modal);
    await page.checkText(page.stopSharingTitle, data.stopSharingModal.title, expected.modal);
    await page.checkTextContains(
      page.stopSharingModal,
      data.stopSharingModal.question,
      expected.modal,
    );

    // Шаг 2: "Stop sharing" в окне "STOP SHARING ECU PROFILE".
    await page.submitStopSharing(expected.unshared);
    await page.checkElementCount(page.stopSharingModal, 0, expected.unshared);
    await page.checkElementCount(page.recipientRow, 0, expected.unshared);
    await page.checkElementCount(page.shareRows, countAfter, expected.unshared);
    await page.checkText(page.profileActiveTab, buildSharingTabText(countAfter), expected.unshared);
    // Запись не возвращается и после перезагрузки вкладки.
    await page.checkEqual(
      await page.openSharingTab(),
      countAfter,
      'число записей вкладки после перезагрузки',
      expected.unshared,
    );
    await page.checkElementCount(page.shareRows, countAfter, expected.unshared);
    await page.checkElementCount(page.recipientRow, 0, expected.unshared);

    // Шаг 3: корневая папка Cal ID F_SUPERDUTY_1112_67LCA в сессии техника B.
    const publicRoot = await recipient.openCaseRoot('public');
    for (const name of [data.sharedProfile.name, ...Object.values(data.copyNames)])
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(publicRoot),
      [],
      'профиль и копии на вкладке PUBLIC техника B',
      expected.revoked,
    );
    const draftRoot = await recipient.openCaseRoot('draft');
    await recipient.checkElementCount(
      recipient.getProfileRow(data.copyNames.draft),
      0,
      expected.revoked,
    );
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(draftRoot),
      [],
      'копии профиля на вкладке DRAFT техника B',
      expectedResult,
    );
  }
}

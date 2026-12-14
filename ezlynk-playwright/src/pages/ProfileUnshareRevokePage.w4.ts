import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARE_DELETE } from '../testdata/ecuProfileShareDelete.w4.js';
import { PROFILE_UNSHARE_REVOKE as data } from '../testdata/profileUnshareRevoke.w4.js';
import { EcuProfileShareDeletePage } from './EcuProfileShareDeletePage.w4.js';
import type { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.w4.js';

type ProfileUnshareFixtures = Parameters<
  Parameters<typeof import('../testdata/profileUnshareRevokeFixtures.w4.js').test>[2]
>[0];

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Окно "MY SHARED ECU PROFILES" техника A (кейс AA-900884-001): "Sharing To Techs" → "SHARED BY ME" →
 * запись техника B → "[N] profiles" Cal ID F_SUPERDUTY_1112_67LCA; "Unshare" и "Done" в секции
 * "ALREADY SHARED". Для Preconditions и Cleanup — шара профиля "AAT-REAL ECMTCM 1" технику B
 * с вкладки "INFO" профиля через меню 3dot → "Share with technician".
 */
export class ProfileUnshareRevokePage extends EcuProfileShareDeletePage {
  /**
   * Находит ячейку имени техника B на вкладке "SHARED BY ME" (открывает его Cal ID).
   * @returns Локатор ячейки.
   */
  get recipientNameCell(): Locator {
    return this.recipientShareRow.locator('app-table-body-cell.pointer').first();
  }

  /**
   * Находит строку Cal ID F_SUPERDUTY_1112_67LCA на странице "ECU Profiles shared by me".
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.page
      .locator('app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: buildExactText(data.calId) }) });
  }

  /**
   * Находит ссылку "[N] profiles" в записи Cal ID.
   * @returns Локатор ссылки.
   */
  get calIdProfilesLink(): Locator {
    return this.calIdRow.locator('.calid-count');
  }

  /**
   * Находит окно "MY SHARED ECU PROFILES".
   * @returns Локатор окна.
   */
  get sharedProfilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me');
  }

  /**
   * Находит заголовок секции "ALREADY SHARED (N)" окна.
   * @returns Локатор заголовка.
   */
  get alreadySharedTitle(): Locator {
    return this.sharedProfilesModal.locator('.shared-by-me-ecu-profiles-list__title._shared');
  }

  /**
   * Находит загруженные списки окна (ALREADY SHARED и AVAILABLE FOR SHARING).
   * @returns Локатор списков.
   */
  get loadedProfileLists(): Locator {
    return this.sharedProfilesModal.locator('.shared-by-me-ecu-profiles-list._loaded');
  }

  /**
   * Находит запись профиля "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED".
   * @returns Локатор строки профиля.
   */
  get alreadySharedProfile(): Locator {
    return this.sharedProfilesModal.locator(
      `ul.share-ecu-profiles-and-folders-tree._already-shared > li[title="${data.sharedProfile.name}"]`,
    );
  }

  /**
   * Находит кнопку "Unshare"/"Share" в записи профиля секции "ALREADY SHARED".
   * @returns Локатор кнопки.
   */
  get alreadySharedProfileButton(): Locator {
    return this.alreadySharedProfile.locator('.share-ecu-profiles-and-folders-tree__share-button');
  }

  /**
   * Находит кнопку "Done" окна.
   * @returns Локатор кнопки.
   */
  get doneButton(): Locator {
    return this.sharedProfilesModal.locator('app-button.done-button');
  }

  /**
   * Находит кнопку "Cancel" окна.
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.sharedProfilesModal.locator('app-button').filter({ hasText: /^\s*Cancel\s*$/ });
  }

  /**
   * Подключает ожидание успешного ответа стенда по методу и началу пути.
   * @param method HTTP-метод.
   * @param prefix Начало пути запроса.
   * @returns Ожидание ответа.
   */
  trackPrefixResponse(method: string, prefix: string): Promise<Response> {
    return this.trackSlowResponse(method, (path) => path.startsWith(prefix));
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" из открытой страницы "ECU Profiles shared by me":
   * ссылка "[N] profiles" в записи Cal ID и ожидание обоих списков окна. Если стенд не успел ответить
   * и показал окно "REQUEST NOT COMPLETED", оно закрывается "OK" и ссылка нажимается снова.
   */
  async openProfilesModalFromCalIds(): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const listed = this.trackPrefixResponse('POST', data.api.modalLists);
      await this.click(this.calIdProfilesLink);
      const loaded =
        await test.step(`Дождаться списков окна [путь=${data.api.modalLists}, попытка=${attempt}]`, () =>
          Promise.race([
            listed.then(() => true),
            this.infoModalTitle
              .first()
              .waitFor({ timeout: data.modalListsTimeoutMs })
              .then(() => false),
          ]));
      if (loaded) break;
      if (attempt >= data.modalOpenAttempts)
        throw new Error(`Списки окна MY SHARED ECU PROFILES не загрузились за ${attempt} попытки`);
      await this.click(this.getModalButton('app-info-modal', 'OK').first());
      await this.waitFor(this.infoModalContent.first(), 'detached');
      const opened = await test.step(`Проверить открытое окно [попытка=${attempt}]`, async () =>
        (await this.sharedProfilesModal.count()) > 0);
      if (opened) {
        await this.click(this.cancelButton);
        await this.waitFor(this.sharedProfilesModal, 'detached');
      }
    }
    await this.waitFor(this.alreadySharedTitle);
    await this.waitFor(this.loadedProfileLists.first());
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" техника B и Cal ID кейса со вкладки "SHARED BY ME".
   * @returns Признак записи "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED"; false — шары нет.
   */
  async openSharedProfilesModal(): Promise<boolean> {
    if (!(await this.readRecipientListed())) return false;
    const calIds = this.trackPrefixResponse('GET', data.api.calIdsPrefix);
    await this.click(this.recipientNameCell);
    await test.step(`Дождаться списка Cal ID техника B [путь=${data.api.calIdsPrefix}]`, () =>
      calIds);
    await this.waitFor(this.page.locator('app-table-body-row').first());
    const hasCalId = await test.step(`Проверить запись Cal ID [cal_id=${data.calId}]`, async () =>
      (await this.calIdRow.count()) > 0);
    if (!hasCalId) return false;
    await this.openProfilesModalFromCalIds();
    return test.step(`Проверить профиль в ALREADY SHARED [профиль=${data.sharedProfile.name}]`, async () =>
      (await this.alreadySharedProfile.count()) > 0);
  }

  /**
   * Расшаривает "AAT-REAL ECMTCM 1" технику B с вкладки "INFO" профиля: 3dot → "Share with technician",
   * Email техника B, "Next", Cal ID F_SUPERDUTY_1112_67LCA, "Next", чекбокс профиля, "Next",
   * "Add uses:" без изменений (0) и "Share".
   */
  async submitProfileShareFromInfo(): Promise<void> {
    const { name } = data.sharedProfile;
    const id = await this.findRootProfileId('public', name);
    if (id === undefined)
      throw new Error(`Профиль "${name}" не найден в корне Cal ID ${data.calId}`);
    await this.openProfileInfo(id);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    const calId = this.getCalIdItem(data.calId);
    const checkmark = calId.locator('.wizard-row__checkmark img');
    const selected = await test.step(`Проверить выбор Cal ID [cal_id=${data.calId}]`, async () =>
      (await checkmark.count()) > 0);
    if (!selected) await this.click(calId);
    await this.waitFor(checkmark);
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(name);
    await this.scrollToRow(profile);
    if (!CHECKED_CLASS.test((await this.getAttribute(profile, 'class')) ?? ''))
      await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Preconditions кейса: вход техника A, шара "AAT-REAL ECMTCM 1" технику B (создаётся, если её нет),
   * public- и draft-копии техника B; стартовое окно "MY SHARED ECU PROFILES" техника A.
   * @param recipient Техник B в отдельной сессии браузера.
   */
  async prepareUnshareCase(recipient: ProfileUnshareRecipientTechnician): Promise<void> {
    this.recipientEmail = ECU_PROFILE_SHARE_DELETE.readEnv('TECH_B_EMAIL');
    await this.logIn();
    this.loggedIn = true;
    if (!(await this.openSharedProfilesModal())) await this.submitProfileShareFromInfo();
    await recipient.prepareCaseCopies();
    await this.checkEqual(
      await this.openSharedProfilesModal(),
      true,
      'профиль кейса в секции ALREADY SHARED до шага 1',
    );
  }

  /**
   * Cleanup: восстанавливает шару "AAT-REAL ECMTCM 1" технику B с вкладки "INFO", если её нет.
   */
  async restoreCaseShare(): Promise<void> {
    if (!this.loggedIn) return;
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(ECU_PROFILE_SHARE_DELETE.routes.customers);
    if (await this.openSharedProfilesModal()) return;
    await this.submitProfileShareFromInfo();
  }

  /**
   * Шаги 1–3 кейса AA-900884-001: "Unshare" профиля в секции "ALREADY SHARED", "Done" и поиск профиля
   * и копий в корневой папке Cal ID техника B.
   * @param fixtures Фикстуры кейса: окно техника A и сессия техника B.
   */
  static async checkProfileUnshareRevoked({
    profileUnsharePage: page,
    profileUnshareRecipient: recipient,
    expectedResult,
  }: ProfileUnshareFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Unshare" в записи профиля секции "ALREADY SHARED".
    await page.hover(page.alreadySharedProfile);
    await page.click(page.alreadySharedProfileButton);
    await page.checkClass(page.alreadySharedProfileButton, /(^|\s)_to-share(\s|$)/);

    // Шаг 2: "Done".
    const saved = page.trackPrefixResponse('PUT', shareData.api.share);
    await page.click(page.doneButton);
    const response = await test.step(`Дождаться сохранения шар [путь=${shareData.api.share}]`, () =>
      saved);
    await page.checkEqual(response.ok(), true, 'успешный ответ сохранения шар', expected.unshared);
    await page.checkElementCount(page.sharedProfilesModal, 0, expected.unshared);
    await page.openProfilesModalFromCalIds();
    await page.checkElementCount(page.alreadySharedProfile, 0, expected.unshared);
    await page.click(page.cancelButton);
    await page.waitFor(page.sharedProfilesModal, 'detached');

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

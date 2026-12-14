import { test, type Locator, type Page } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_OEM_SHARE as data } from '../testdata/ecuProfileOemShare.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileAddDetailsPage } from './EcuProfileAddDetailsPage.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.js';

type OemShareFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemShareFixtures.js').test>[2]
>[0];

/** Профиль из ответа доступных для шаринга профилей шага "3. SELECT PROFILES". */
type AvailableItems = {
  ecuProfiles?: { id: number; name: string; availableTiers?: unknown[] }[];
};

/** Класс кнопки app-button в активном состоянии. */
const ENABLED_CLASS = /^(?!.*(^|\s)disabled(\s|$)).*$/;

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
 * Вкладка INFO public OEM-профиля техника A "AA-900491 OEM" (с меткой прогона), меню 3dot и визард "NEW SHARE"
 * (кейс AA-900491-001). Preconditions: создание профиля визардом "Add ECU Profile"; Cleanup: "Unshare" на вкладке
 * "TECH-TO-TECH SHARING", удаление писем прогона и профиля.
 */
export class EcuProfileOemSharePage extends EcuProfileNewSharePage {
  /** Визард "Add ECU Profile" на той же странице техника A: создаёт OEM-профиль кейса. */
  private readonly creator: EcuProfileAddDetailsPage;
  /** Идентификатор созданного OEM-профиля кейса. */
  private caseProfileId: number | undefined;
  /** Вход техником A выполнен: без него уборка невозможна. */
  private caseLoggedIn = false;
  /** "Share" нажата: Cleanup отменяет шару технику B. */
  private shareSubmitted = false;
  /** Время начала теста: письма ищутся с суток до него. */
  private readonly caseStartedAt = new Date();
  /** Ящик IMAP, куда приходят письма технику B. */
  private readonly caseInbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.creator = new EcuProfileAddDetailsPage(page);
  }

  /**
   * Находит заголовки всплывающих уведомлений приложения.
   * @returns Локатор заголовков уведомлений.
   */
  get toastTitles(): Locator {
    return this.page.locator('app-notification-container .notification__title');
  }

  /**
   * Находит запись техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строки шары.
   */
  get recipientSharingRow(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row').filter({
      has: this.page.locator('.company-name', { hasText: buildExactText(data.recipientName) }),
    });
  }

  /**
   * Находит окно "STOP SHARING ECU PROFILE" (хост app-confirm-modal не имеет размеров).
   * @returns Локатор содержимого окна.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Возвращает идентификатор созданного OEM-профиля кейса.
   * @returns Идентификатор профиля.
   */
  getCaseProfileId(): number {
    if (this.caseProfileId === undefined) throw new Error(`Профиль ${data.profileName} не создан`);
    return this.caseProfileId;
  }

  /**
   * Создаёт public OEM-профиль кейса визардом "Add ECU Profile" строки Cal ID: имя с меткой прогона, только
   * ECM-файл F1112C67E.bin с "Yes" в "Is this file OEM?"; при одном OEM-файле "Create" — на шаге "4. Add details".
   */
  async createCaseProfile(): Promise<void> {
    const creator = this.creator;
    await creator.saveEcmFile();
    await creator.openPublicCalIdTable();
    await creator.trackMapConfigs();
    await creator.click(creator.addProfileButton);
    await creator.waitFor(creator.activeTitle);
    await creator.waitForMapConfigs();
    await creator.openWizardStep('Next', data.creationSteps.name);
    const nameInput = creator.activeStep.locator('input[formcontrolname="name"]');
    await creator.fill(nameInput, data.profileName);
    await creator.checkValue(nameInput, data.profileName);
    await creator.openWizardStep('Next', data.creationSteps.upload);
    await creator.selectEcmFile();
    const oemYes = creator.ecmUploadBlock
      .locator('.oem app-radio')
      .filter({ hasText: data.oemYes });
    await creator.click(oemYes.locator('label'));
    await creator.checkClass(oemYes.locator('.dot'), /\bchecked\b/);
    await creator.openWizardStep('Next', data.creationSteps.details);
    const created = creator.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await creator.click(creator.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id: number; isDraft?: boolean };
    this.caseProfileId = body.id;
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
    await this.checkUrl(this.page, data.routes.infoPage);
  }

  /**
   * Находит в корне PUBLIC Cal ID профили кейса этого прогона (остатки прерванного повтора с тем же именем).
   * @returns Идентификаторы профилей.
   */
  async readRunProfileIds(): Promise<number[]> {
    const { profiles = [] } = await this.readCalIdList();
    return profiles
      .filter((profile) => profile.name === data.profileName && isRunName(profile.name))
      .map((profile) => profile.id);
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(id: number): Promise<void> {
    await this.openProfileInfo(id);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title .title'),
      data.deleteModalTitle,
    );
    const deleted = this.creator.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона и проверяет, что их не осталось.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.caseLoggedIn) return;
    for (const id of await this.readRunProfileIds()) await this.deleteProfileFromInfo(id);
    await this.checkEqual(
      (await this.readRunProfileIds()).length,
      0,
      'профилей кейса после удаления',
    );
    this.caseProfileId = undefined;
  }

  /**
   * Cleanup: на вкладке "TECH-TO-TECH SHARING" профиля кейса "Unshare" в записи техника B и "Stop sharing"
   * в окне "STOP SHARING ECU PROFILE".
   */
  async stopCaseProfileSharing(): Promise<void> {
    if (!this.shareSubmitted || this.caseProfileId === undefined) return;
    const id = this.caseProfileId;
    await this.openRoute(data.routes.buildSharing(id));
    await this.waitFor(this.recipientSharingRow);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.hover(this.recipientSharingRow);
    await this.click(
      this.recipientSharingRow.locator('app-list-cell.unshare-button > div.g-button-link'),
    );
    await this.checkText(
      this.stopSharingModal.locator('.title-content .title'),
      data.stopSharingModal.title,
    );
    const path = data.api.buildShares(id);
    const unshared = this.startApiWait('DELETE', path);
    await this.click(
      this.stopSharingModal
        .locator('app-button')
        .filter({ hasText: data.stopSharingModal.confirm }),
    );
    await test.step(`Дождаться отмены шары [путь=${path}]`, () => unshared);
    await this.waitFor(this.recipientSharingRow, 'detached');
    this.shareSubmitted = false;
  }

  /**
   * Находит письма технику B о шаре профиля этого прогона (любая тема "… shared with you" с именем профиля);
   * точную тему проверяет пункт 7.1.
   * @returns Письма о шаре профиля кейса.
   */
  async findCaseMails(): Promise<MailMessage[]> {
    const mails = await this.caseInbox.findMails({
      recipient: this.recipientEmail,
      since: new Date(this.caseStartedAt.getTime() - data.mail.lookbackMs),
    });
    return mails.filter(
      (mail) =>
        data.shareMailPattern.test(mail.subject.trim()) && mail.html.includes(data.profileName),
    );
  }

  /**
   * Шаг 7: дожидается письма о шаре профиля кейса технику B.
   * @returns Найденное письмо или undefined, если оно не пришло за время ожидания.
   */
  async waitForCaseMail(): Promise<MailMessage | undefined> {
    return test.step(`Дождаться письма по IMAP [профиль=${data.profileName}, ожидание_мс=${data.mail.waitMs}]`, async () => {
      const deadline = Date.now() + data.mail.waitMs;
      for (;;) {
        const mails = await this.findCaseMails().catch(() => []);
        const mail = mails[0];
        if (mail || Date.now() >= deadline) return mail;
        await delay(data.mail.pollIntervalMs);
      }
    });
  }

  /**
   * Cleanup: удаляет письма о шаре профиля этого прогона технику B.
   */
  async deleteCaseMails(): Promise<void> {
    if (!this.recipientEmail) return;
    await test.step(`Очистить ящик от писем кейса [тема=${data.shareMailSubject}]`, async () => {
      await this.retryImap(async () => this.caseInbox.deleteMails(await this.findCaseMails()));
    });
  }

  /**
   * Preconditions: вход техником A, удаление остатков прогона, public OEM-профиль кейса и его вкладка INFO.
   */
  async prepareOemShareCase(): Promise<void> {
    this.recipientEmail = data.readEnv('TECH_B_EMAIL');
    await this.logIn();
    this.caseLoggedIn = true;
    await this.deleteRunProfiles();
    await this.createCaseProfile();
    await this.openProfileInfo(this.getCaseProfileId());
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Cleanup: отмена шары технику B, удаление писем прогона, профиля и скачанного файла.
   */
  async cleanUpOemShareCase(): Promise<void> {
    if (!this.caseLoggedIn) return;
    await cleanUpAll([
      () => this.stopCaseProfileSharing(),
      () => this.deleteCaseMails(),
      () => this.deleteRunProfiles(),
      () => this.creator.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Шаги 1–6: меню 3dot, визард "NEW SHARE" до шага "4. ADD USES" (пункты 1.1–6.1).
   */
  async checkWizardSteps(): Promise<void> {
    const { expected } = data;
    const email = this.recipientEmail;

    // Шаг 1: кнопка 3dot.
    await this.click(this.profileMenuButton);
    // 1.1: дропдаун с опцией "Share with technician".
    await this.checkVisibility(this.getMenuItem(data.menu.share), expected.menu);

    // Шаг 2: "Share with technician".
    await this.click(this.getMenuItem(data.menu.share));
    // 2.1: визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".
    await this.checkText(this.wizardTitle, data.wizardTitle, expected.wizard);
    await this.checkText(this.activeBreadcrumb, data.stepTitles.technician, expected.wizard);

    // Шаг 3: Email техника B.
    await this.fillTechnicianEmail(email);
    // 3.1: поле содержит Email техника B (адрес не выводится в отчёт), "Next" активна.
    const value = (await this.getInputValue(this.technicianEmailInput)).trim();
    await this.checkEqual(
      value.toLowerCase() === email.toLowerCase(),
      true,
      'поле содержит Email техника B',
      expected.email,
    );
    await this.checkClass(this.nextButton, ENABLED_CLASS, expected.email);

    // Шаг 4: "Next".
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    // 4.1: шаг "2. CHOOSE CAL ID".
    await this.checkText(this.activeBreadcrumb, data.stepTitles.calId, expected.calIdStep);

    // Шаг 5: "Next" при выбранном текущем Cal ID F_SUPERDUTY_1112_67LCA.
    const calId = this.getCalIdItem(data.calId);
    await this.waitFor(calId);
    await this.waitFor(this.calIdCheckmarks.first());
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.waitFor(calId.locator('.wizard-row__checkmark img:visible'));
    const response = await this.submitNextStep('POST', shareData.api.availableProfiles);
    const available = ((await response.json()) as AvailableItems).ecuProfiles ?? [];
    // 5.1: шаг "3. SELECT PROFILES"; OEM-профиль выбран, контрола тира у него нет.
    await this.checkText(this.activeBreadcrumb, data.stepTitles.profiles, expected.profilesStep);
    const row = this.getTreeProfile(data.profileName);
    await this.waitFor(row);
    await this.scrollToRow(row);
    await this.checkVisibility(row, expected.profilesStep);
    await this.checkClass(row, CHECKED_CLASS, expected.profilesStep);
    await this.checkCheckbox(this.getTreeCheckboxInput(row), {}, expected.profilesStep);
    await this.checkElementCount(this.getTierControl(data.profileName), 0, expected.profilesStep);
    await this.checkElementCount(
      row.locator('app-ecu-profile-tiers-list-for-sharing *'),
      0,
      expected.profilesStep,
    );
    const profile = available.find((item) => item.name === data.profileName);
    await this.checkEqual(
      profile?.availableTiers?.length,
      0,
      'тиры OEM-профиля в данных шага',
      expected.profilesStep,
    );

    // Шаг 6: "Next" при включённом чекбоксе профиля.
    await this.submitNextStep('POST', shareData.api.uses);
    // 6.1: шаг "4. ADD USES".
    await this.checkText(this.activeBreadcrumb, data.stepTitles.uses, expected.usesStep);
  }

  /**
   * Шаг 7: "Share" — визард закрывается, уведомление о шаре и письмо технику B (пункт 7.1).
   */
  async checkShareCreated(): Promise<void> {
    const { expected } = data;
    this.shareSubmitted = true;
    await this.submitShareCreation();
    // 7.1: визард закрыт, уведомление о создании шары, письмо получателю.
    await this.checkElementCount(this.wizard, 0, expected.shared);
    await this.checkVisibility(
      this.toastTitles.filter({ hasText: data.shareCreatedText }),
      expected.shared,
    );
    const mail = await this.waitForCaseMail();
    await this.checkEqual(
      mail?.subject.trim(),
      data.shareMailSubject,
      'тема письма технику B о шаре профиля кейса',
      expected.shared,
    );
  }

  /**
   * Сценарий AA-900491-001: шаринг public OEM-профиля технику B визардом "NEW SHARE" без выбора тира и
   * проверка корневой Public-папки техника B (пункты 1.1–8.1).
   * @param fixtures Подготовленные техник A, техник B и текст итогового пункта.
   */
  static async checkOemShareWithoutTier({
    oemSharePage: page,
    oemShareRecipient: recipient,
    expectedResult,
  }: OemShareFixtures): Promise<void> {
    await page.checkWizardSteps();
    await page.checkShareCreated();

    // Шаг 8: корневая папка Cal ID в сессии техника B.
    await recipient.openCalIdRoot();
    await recipient.scrollToProfile(data.profileName);
    // 8.1: профиль в корневой Public-папке получателя, в столбце "Owner" — "autotester".
    await recipient.checkVisibility(
      recipient.getProfileRow(data.profileName),
      data.expected.recipientRoot,
    );
    await recipient.checkText(
      recipient.getOwnerName(data.profileName),
      buildExactText(data.senderCompanyName),
      expectedResult,
    );
  }
}

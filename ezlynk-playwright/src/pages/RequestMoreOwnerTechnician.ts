import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { REQUEST_MORE_OWNER_CONTACTS as data } from '../testdata/requestMoreOwnerContacts.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.w2.js';

/** Профиль из списка корневой папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Владелец без телефона кейса AA-900357-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900357 tech", пустой "Contact phone" (Preconditions).
 */
export class RequestMoreOwnerTechnician extends ShareRecipientTechnician {
  /**
   * Построитель адресов владельца по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildOwnerEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration": "Contact phone" не заполняется.
   * @returns "Name displayed" и пустой "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.ownerForm;
  }
}

/**
 * Профиль "AA-900357 profile" владельца без телефона: создание через "+ New" → "Create ECU Profile"
 * в папке Cal ID, шара технику A через "New share" вкладки "SHARED BY ME" и Cleanup шары и профиля.
 */
export class RequestMoreOwnerProfilePage extends EcuProfileShareUsesPage {
  /** Визард создания профиля и удаление профиля (общие локаторы кейса AA-900434). */
  private readonly creation: EcuProfileCreationPage;

  /** Признак, что профиль мог быть создан и Cleanup должен его искать. */
  private profileRequested = false;

  /**
   * Связывает страницу владельца с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница владельца.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.creation = new EcuProfileCreationPage(page);
  }

  /**
   * Находит строку профиля владельца в папке Cal ID по идентификатору.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getOwnerProfileRow(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Читает профили корневой папки Cal ID владельца через API с параметрами UI.
   * @returns Профили корневой папки.
   */
  async readOwnerProfiles(): Promise<ListedProfile[]> {
    return test.step(`Прочитать профили папки Cal ID [путь=${data.api.listPath}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.list, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${data.api.listPath}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Закрывает подсказку нового техника "You can switch between applications here." кнопкой "Got it!":
   * она перекрывает кнопки в правой верхней части страницы.
   */
  async closeSwitchAppsHint(): Promise<void> {
    const gotIt = this.page.getByText('Got it!', { exact: true });
    if (!(await gotIt.isVisible())) return;
    await this.click(gotIt);
    await this.waitFor(gotIt, 'hidden');
  }

  /**
   * Выбирает ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   * @param file Содержимое F1112C67E.bin, скачанного техником A.
   */
  async selectOwnerEcmFile(file: Buffer): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageLoadTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.creation.startSlowResponseWait(
      data.api.validateEcm,
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.creation.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer: file });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.creation.oemNoRadio);
  }

  /**
   * Открывает корневую папку Cal ID владельца на вкладке PUBLIC: портал нового техника после входа
   * грузится дольше обычного тайм-аута ожидания элемента; подсказка "Got it!" закрывается.
   */
  async openOwnerCalIdRoot(): Promise<void> {
    await this.openRoute(data.routes.calIdRoot);
    await test.step(`Дождаться папки Cal ID владельца [кнопка=${this.newButton}]`, async () => {
      await this.newButton.waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
    await this.closeSwitchAppsHint();
  }

  /**
   * Preconditions: создаёт public-профиль "AA-900357 profile" в папке Cal ID F_SUPERDUTY_1112_67LCA:
   * "+ New" → "Create ECU Profile" → имя → ECM-файл, "No" в "Is this file OEM?" → "No configuration" →
   * "Next" на "5. Add details" → "PUBLIC PROFILE" → "Create".
   * @param file Содержимое F1112C67E.bin.
   */
  async createOwnerProfile(file: Buffer): Promise<void> {
    const wizard = this.creation;
    await this.openOwnerCalIdRoot();
    await wizard.trackMapConfigs();
    await this.click(this.newButton);
    await this.click(this.findNewOption(data.texts.createProfile));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.review);
    await wizard.waitForMapConfigs();
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.name);
    await this.fill(
      wizard.activeStep.locator('input[formcontrolname="name"]'),
      data.ownerProfileName,
    );
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.upload);
    await this.selectOwnerEcmFile(file);
    await this.click(wizard.oemNoRadio.locator('label'));
    await this.checkClass(wizard.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.configuration);
    await this.click(wizard.noConfigurationItem);
    await this.checkClass(wizard.noConfigurationItem, /\bcheck\b/);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.details);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.createAs);
    await this.click(wizard.publicProfileRadio.locator('label'));
    await this.checkClass(wizard.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    // Выбор PUBLIC сам снимает "Open in Editor"; повторный клик отметил бы его снова.
    if (await wizard.openInEditorBox.locator('.icon.checked').count())
      await this.click(wizard.openInEditorBox);
    const created = wizard.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    this.profileRequested = true;
    await this.click(wizard.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля владельца принято стендом');
    await this.waitFor(wizard.creationWizard, 'detached');
  }

  /**
   * Preconditions: "New share" на вкладке "SHARED BY ME" → Email техника A → "Next" → Cal ID и профиль
   * "AA-900357 profile" → uses 5 → "Share" на шаге "4. ADD USES".
   */
  async submitOwnerProfileShare(): Promise<void> {
    this.recipientEmail = data.readEnv('TECH_A_EMAIL');
    this.loggedIn = true;
    await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.ownerProfileName);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fill(this.usesInput, String(data.uses));
    this.sharesCreated = true;
    await this.submitShareWithUses();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Cleanup владельца: "Delete shares" в записи техника A и "Delete" в окне "DELETE SHARES",
   * затем профиль "AA-900357 profile" через 3dot → "Delete" и "Delete" в окне "DELETE 1 ITEM".
   */
  async cleanUpOwnerCase(): Promise<void> {
    await this.cleanUpShares();
    if (!this.profileRequested) return;
    const own = (await this.readOwnerProfiles()).filter(
      (profile) => profile.name === data.ownerProfileName,
    );
    for (const profile of own) {
      await this.openOwnerCalIdRoot();
      const row = this.getOwnerProfileRow(profile.id);
      await test.step(`Дождаться строки профиля владельца [профиль=${profile.id}]`, () =>
        row.waitFor({ timeout: data.pageLoadTimeoutMs }));
      await this.creation.deleteProfileRow(row);
    }
    this.profileRequested = false;
  }
}

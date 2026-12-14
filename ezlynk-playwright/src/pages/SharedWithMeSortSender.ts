import { expect, test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import {
  SHARED_WITH_ME_SORT as data,
  type CalibrationSource,
  type WithMeSender,
} from '../testdata/sharedWithMeSort.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.w2.js';

/** Профиль из списка корневой папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Техник-отправитель кейса AA-900840-001 в отдельной сессии браузера: подтверждённый логин
 * {{MAIL_LOCAL}}+aa900840-<s1|s2>-<метка прогона> с аккаунтом техника "AA-900840 <A|B> sender <метка>".
 */
export class SharedWithMeSortSenderTechnician extends ShareRecipientTechnician {
  /**
   * Связывает отправителя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   * @param sender Отправитель кейса.
   */
  constructor(
    page: Page,
    readonly sender: WithMeSender,
  ) {
    super(page);
  }

  /**
   * Построитель адресов отправителя по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return (attempt) => data.buildSenderEmail(this.sender, attempt);
  }

  /**
   * Данные страницы "Fill in to complete the registration": имя отправителя, "Contact phone" пуст.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return { name: data.buildSenderName(this.sender), phone: '' };
  }
}

/**
 * Профили и шары отправителя: public-профиль в папке каждого своего Cal ID ("+ New" → "Create ECU Profile"),
 * шара каждого Cal ID технику A через "New share" вкладки "SHARED BY ME"; Cleanup — шары и профили.
 */
export class SharedWithMeSortSenderProfiles extends EcuProfileShareUsesPage {
  /** Визард создания профиля и удаление профиля (общие локаторы кейса AA-900434). */
  private readonly creation: EcuProfileCreationPage;

  /** Cal ID, в которых профиль отправителя мог быть создан и Cleanup должен его искать. */
  private readonly requestedCalIds = new Set<string>();

  /**
   * Связывает страницу отправителя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отправителя.
   * @param repeatIndex Номер повтора теста.
   * @param sender Отправитель кейса.
   */
  constructor(
    page: Page,
    repeatIndex: number,
    readonly sender: WithMeSender,
  ) {
    super(page, repeatIndex);
    this.creation = new EcuProfileCreationPage(page);
  }

  /**
   * Находит строку профиля отправителя в папке Cal ID по идентификатору.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getSenderProfileRow(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит вариант "No" вопроса "Is this file OEM?" блока ECM текущего шага визарда.
   * @returns Локатор радиокнопки.
   */
  get oemNoRadio(): Locator {
    return this.creation.activeStep
      .locator('.oem app-radio')
      .filter({ hasText: /^\s*No\s*$/ })
      .first();
  }

  /**
   * Находит область загрузки файла ECM текущего шага визарда.
   * @returns Локатор области загрузки.
   */
  get ecmUploadArea(): Locator {
    return this.creation.activeStep
      .locator('app-ecu-profile-binary-file-upload .file-uploader-container')
      .first();
  }

  /**
   * Читает профили корневой папки Cal ID отправителя через API с параметрами UI.
   * @param calId Cal ID папки.
   * @returns Профили корневой папки.
   */
  async readSenderProfiles(calId: string): Promise<ListedProfile[]> {
    return test.step(`Прочитать профили папки Cal ID [CalId=${calId}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.buildList(calId), data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`Список профилей ${calId}: HTTP ${response.status()}`);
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
   * Открывает корневую папку Cal ID отправителя на вкладке PUBLIC: портал нового техника после входа
   * грузится дольше обычного тайм-аута ожидания элемента; подсказка "Got it!" закрывается.
   * @param calId Cal ID папки.
   */
  async openSenderCalIdRoot(calId: string): Promise<void> {
    await this.openRoute(data.routes.buildCalIdRoot(calId));
    await test.step(`Дождаться папки Cal ID отправителя [CalId=${calId}, кнопка=${this.newButton}]`, async () => {
      await this.newButton.waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
    await this.closeSwitchAppsHint();
  }

  /**
   * Выбирает файл ECM в диалоге выбора файла, дожидается проверки файла стендом и отвечает "No" на вопрос OEM.
   * @param source Файл калибровки.
   * @param file Содержимое файла, скачанного техником A.
   */
  async selectSenderEcmFile(source: CalibrationSource, file: Buffer): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageLoadTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.creation.startSlowResponseWait(
      data.api.validateEcm,
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadArea);
    await test.step(`Выбрать файл в диалоге [файл=${source.fileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: source.fileName, mimeType: 'application/octet-stream', buffer: file });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка файла ${source.fileName} принята стендом`);
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
  }

  /**
   * Нажимает "Next" шага 1 визарда, пока не откроется шаг 2: до чтения конфигураций карт Cal ID шаг 1
   * игнорирует "Next".
   */
  async submitReviewStep(): Promise<void> {
    const wizard = this.creation;
    await test.step(`Нажать Next шага 1 визарда [шаг=${wizard.activeTitle}]`, async () => {
      await expect(async () => {
        if (data.texts.stepTitles.review.test(await wizard.activeTitle.innerText()))
          await wizard.getActiveButton('Next').click({ timeout: data.pageLoadTimeoutMs });
        await expect(wizard.activeTitle).toHaveText(data.texts.stepTitles.name, { timeout: 5_000 });
      }).toPass({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Preconditions: создаёт public-профиль отправителя в папке Cal ID: "+ New" → "Create ECU Profile" → имя →
   * файл ECM (и "No" в "Is this file OEM?", если вопрос есть) → "No configuration" → "Next" на "5. Add details"
   * → "PUBLIC PROFILE" → "Create".
   * @param source Файл калибровки Cal ID.
   * @param file Содержимое файла.
   */
  async createSenderProfile(source: CalibrationSource, file: Buffer): Promise<void> {
    const wizard = this.creation;
    await this.openSenderCalIdRoot(source.calId);
    const mapConfigsPath = data.api.buildMapConfigs(source.calId);
    const mapConfigs = this.creation.startSlowResponseWait(
      mapConfigsPath,
      (response) => new URL(response.url()).pathname === mapConfigsPath,
      data.pageLoadTimeoutMs,
    );
    await this.click(this.newButton);
    await this.click(this.findNewOption(data.texts.createProfile));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.review);
    await (await mapConfigs()).finished();
    await this.submitReviewStep();
    await this.fill(
      wizard.activeStep.locator('input[formcontrolname="name"]'),
      data.buildProfileName(this.sender, source.calId),
    );
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, data.texts.stepTitles.upload);
    await this.selectSenderEcmFile(source, file);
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
    this.requestedCalIds.add(source.calId);
    await this.click(wizard.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля отправителя принято стендом');
    await this.waitFor(wizard.creationWizard, 'detached');
  }

  /**
   * Preconditions: "New share" на вкладке "SHARED BY ME" → Email техника A → "Next" → Cal ID и профиль
   * отправителя → uses → "Share" на шаге "4. ADD USES".
   * @param calId Cal ID шары.
   */
  async submitSenderShare(calId: string): Promise<void> {
    this.recipientEmail = data.readEnv('TECH_A_EMAIL');
    this.loggedIn = true;
    await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.buildProfileName(this.sender, calId));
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
   * Preconditions отправителя: профиль и шара технику A по каждому своему Cal ID.
   * @param files Содержимое файлов калибровки по Cal ID.
   */
  async prepareSenderShares(files: Map<string, Buffer>): Promise<void> {
    for (const calId of this.sender.calIds) {
      const source = data.sources.find((item) => item.calId === calId);
      const file = files.get(calId);
      if (!source || !file) throw new Error(`Нет файла калибровки для Cal ID ${calId}`);
      await this.createSenderProfile(source, file);
    }
    for (const calId of this.sender.calIds) await this.submitSenderShare(calId);
  }

  /**
   * Cleanup отправителя: "Delete shares" в записи техника A и "Delete" в окне "DELETE SHARES",
   * затем свои профили через 3dot → "Delete" и "Delete" в окне "DELETE 1 ITEM".
   */
  async cleanUpSender(): Promise<void> {
    await this.cleanUpShares();
    for (const calId of [...this.requestedCalIds]) {
      const name = data.buildProfileName(this.sender, calId);
      const own = (await this.readSenderProfiles(calId)).filter((profile) => profile.name === name);
      for (const profile of own) {
        await this.openSenderCalIdRoot(calId);
        const row = this.getSenderProfileRow(profile.id);
        await test.step(`Дождаться строки профиля отправителя [профиль=${profile.id}]`, () =>
          row.waitFor({ timeout: data.pageLoadTimeoutMs }));
        await this.creation.deleteProfileRow(row);
      }
      this.requestedCalIds.delete(calId);
    }
  }
}

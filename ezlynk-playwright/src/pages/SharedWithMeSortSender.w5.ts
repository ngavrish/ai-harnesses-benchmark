import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import {
  SHARED_WITH_ME_SORT as data,
  type CalibrationSource,
  type WithMeSender,
} from '../testdata/sharedWithMeSort.w5.js';
import { formatExactText, SharedWithMeSortBase } from './SharedWithMeSortBase.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.w2.w5-1.js';

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Профиль, созданный этим прогоном: Cal ID папки и идентификатор (если стенд вернул его). */
type CreatedProfile = { calId: string; name: string; id?: number };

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
 * шара каждого Cal ID технику A через "New share" вкладки "SHARED BY ME"; Cleanup — свои шары и свои
 * профили по id.
 */
export class SharedWithMeSortSenderProfiles extends SharedWithMeSortBase {
  /** Профили, создание которых запустил этот прогон: Cleanup удаляет только их. */
  private readonly createdProfiles: CreatedProfile[] = [];

  /** Признак отправленной шары технику A: без него Cleanup шар не выполняется. */
  private sharesRequested = false;

  /**
   * Связывает страницу отправителя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отправителя.
   * @param sender Отправитель кейса.
   */
  constructor(
    page: Page,
    readonly sender: WithMeSender,
  ) {
    super(page);
  }

  /**
   * Находит визард создания ECU-профиля.
   * @returns Локатор компонента визарда.
   */
  get creationWizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.creationWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда создания профиля.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда создания профиля по тексту.
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт "No configuration" списка ECM CONFIGURATION.
   * @returns Локатор пункта списка.
   */
  get noConfigurationItem(): Locator {
    return this.activeStep.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит переключатель "PUBLIC PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get publicProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит вариант "No" вопроса "Is this file OEM?" блока ECM текущего шага визарда.
   * @returns Локатор радиокнопки.
   */
  get oemNoRadio(): Locator {
    return this.activeStep
      .locator('.oem app-radio')
      .filter({ hasText: /^\s*No\s*$/ })
      .first();
  }

  /**
   * Находит область загрузки файла ECM текущего шага визарда.
   * @returns Локатор области загрузки.
   */
  get ecmUploadArea(): Locator {
    return this.activeStep
      .locator('app-ecu-profile-binary-file-upload .file-uploader-container')
      .first();
  }

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции.
   * @returns Локатор опции.
   */
  findNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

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
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит отображаемый шаг визарда "NEW SHARE".
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки ("Next", "Share").
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${shareData.emailPlaceholder}"]`);
  }

  /**
   * Находит строку Cal ID шага "2. CHOOSE CAL ID" по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', { hasText: formatExactText(calId) }),
    });
  }

  /**
   * Находит строку профиля в дереве шага "3. SELECT PROFILES".
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfile(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`,
    );
  }

  /**
   * Находит поле "Add uses:" шага "4. ADD USES" (один выбранный профиль — одна строка рейт-тега).
   * @returns Локатор поля ввода.
   */
  get usesInput(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Находит строку техника A на вкладке "SHARED BY ME" по Email.
   * @returns Локатор строки таблицы.
   */
  get techAShareRow(): Locator {
    const email = data.readEnv('TECH_A_EMAIL');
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
   * Находит окно подтверждения "DELETE SHARES".
   * @returns Локатор окна подтверждения.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Ставит ожидание успешного ответа на действие в UI по методу и пути.
   * @param method HTTP-метод.
   * @param pathname Путь запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, pathname: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      pathname,
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === pathname.toLowerCase() &&
        response.ok(),
      data.pageLoadTimeoutMs,
    );
  }

  /**
   * Нажимает "Next" визарда "NEW SHARE" после ухода спиннера и ждёт ответа, который загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param pathname Путь запроса следующего шага.
   */
  async submitNextStep(method: string, pathname: string): Promise<void> {
    const loaded = this.startApiWait(method, pathname);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.getWizardButton('Next'));
    await loaded();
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
    const validated = this.startSlowResponseWait(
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
    await test.step(`Нажать Next шага 1 визарда [шаг=${this.activeTitle}]`, async () => {
      await expect(async () => {
        if (data.texts.stepTitles.review.test(await this.activeTitle.innerText()))
          await this.getActiveButton('Next').click({ timeout: data.pageLoadTimeoutMs });
        await expect(this.activeTitle).toHaveText(data.texts.stepTitles.name, { timeout: 5_000 });
      }).toPass({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Preconditions: создаёт public-профиль отправителя в папке Cal ID: "+ New" → "Create ECU Profile" → имя →
   * файл ECM и "No" в "Is this file OEM?" → "No configuration" → "Next" на "5. Add details"
   * → "PUBLIC PROFILE" → "Create". Идентификатор профиля берётся из ответа стенда на "Create".
   * @param source Файл калибровки Cal ID.
   * @param file Содержимое файла.
   */
  async createSenderProfile(source: CalibrationSource, file: Buffer): Promise<void> {
    await this.openSenderCalIdRoot(source.calId);
    const mapConfigsPath = data.api.buildMapConfigs(source.calId);
    const mapConfigs = this.startSlowResponseWait(
      mapConfigsPath,
      (response) => new URL(response.url()).pathname === mapConfigsPath,
      data.pageLoadTimeoutMs,
    );
    await this.click(this.newButton);
    await this.click(this.findNewOption(data.texts.createProfile));
    await this.checkText(this.activeTitle, data.texts.stepTitles.review);
    await (await mapConfigs()).finished();
    await this.submitReviewStep();
    const name = data.buildProfileName(this.sender, source.calId);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), name);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.texts.stepTitles.upload);
    await this.selectSenderEcmFile(source, file);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.texts.stepTitles.configuration);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.texts.stepTitles.details);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.texts.stepTitles.createAs);
    await this.click(this.publicProfileRadio.locator('label'));
    await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    // Выбор PUBLIC сам снимает "Open in Editor"; повторный клик отметил бы его снова.
    if (await this.openInEditorBox.locator('.icon.checked').count())
      await this.click(this.openInEditorBox);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    const record: CreatedProfile = { calId: source.calId, name };
    this.createdProfiles.push(record);
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля отправителя принято стендом');
    record.id =
      await test.step(`Прочитать id созданного профиля [путь=${data.api.createProfile}]`, async () =>
        ((await response.json()) as { id: number }).id);
    await this.waitFor(this.creationWizard, 'detached');
  }

  /**
   * Открывает вкладку "SHARED BY ME" и дожидается списка шар и ухода глобального спиннера.
   */
  async openSharedByMe(): Promise<void> {
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    await listed();
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Preconditions: "New share" на вкладке "SHARED BY ME" → Email техника A → "Next" → Cal ID и профиль
   * отправителя → uses → "Share" на шаге "4. ADD USES".
   * @param calId Cal ID шары.
   */
  async submitSenderShare(calId: string): Promise<void> {
    await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    const suggested = this.startApiWait('GET', shareData.api.technicianEmails);
    await this.fill(this.technicianEmailInput, data.readEnv('TECH_A_EMAIL'), { sensitive: true });
    await suggested();
    await this.waitFor(this.getWizardButton('Next').and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.buildProfileName(this.sender, calId));
    await test.step(`Прокрутить дерево профилей до строки [локатор=${profile}]`, () =>
      profile.scrollIntoViewIfNeeded());
    await this.click(profile.locator('app-check-box label').first());
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fill(this.usesInput, String(data.uses));
    const shared = this.startApiWait('POST', shareData.api.share);
    this.sharesRequested = true;
    await this.click(this.getWizardButton('Share'));
    await shared();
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
   * Cleanup: "Delete shares" в записи техника A на вкладке "SHARED BY ME" отправителя и "Delete"
   * в окне "DELETE SHARES". У свежего отправителя других получателей нет.
   */
  async deleteTechAShares(): Promise<void> {
    if (!this.sharesRequested) return;
    await this.openSharedByMe();
    if ((await this.techAShareRow.count()) === 0) {
      this.sharesRequested = false;
      return;
    }
    await this.hover(this.techAShareRow);
    await this.click(this.techAShareRow.locator('.delete-shares-link'));
    await this.waitFor(this.confirmModal);
    const deleted = this.startSlowResponseWait(
      shareData.api.sharingPrefix,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(shareData.api.sharingPrefix) &&
        response.ok(),
      data.pageLoadTimeoutMs,
    );
    await this.click(
      this.confirmModal.locator('app-button').filter({ hasText: formatExactText('Delete') }),
    );
    await deleted();
    await this.waitFor(this.techAShareRow, 'detached');
    this.sharesRequested = false;
  }

  /**
   * Cleanup отправителя: свои шары технику A, затем свои профили по id через вкладку INFO
   * (3dot → "Delete" → "Delete"). Если ответ "Create" не дошёл, id берётся из своей строки в папке Cal ID.
   */
  async cleanUpSender(): Promise<void> {
    await this.deleteTechAShares();
    for (const profile of [...this.createdProfiles]) {
      const id = profile.id ?? (await this.readProfileIdByName(profile.calId, profile.name));
      if (id !== undefined) await this.deleteOwnProfileById(profile.calId, id);
      this.createdProfiles.splice(this.createdProfiles.indexOf(profile), 1);
    }
  }
}

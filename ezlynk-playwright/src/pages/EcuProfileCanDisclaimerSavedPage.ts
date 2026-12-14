import { expect, test, type Browser, type BrowserContext, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_CAN_DISCLAIMER_SAVED as data } from '../testdata/ecuProfileCanDisclaimerSaved.js';
import { GUEST_TECHNICIAN_REGISTRATION as registration } from '../testdata/guestTechnicianRegistration.js';
import { EcuProfileCanDisclaimerCancelPage } from './EcuProfileCanDisclaimerCancelPage.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type CanDisclaimerSavedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDisclaimerSavedFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Повторное открытие вкладки CAN-команд при сохранённом принятии disclaimer (AA-900377-001).
 * Флаг CanCommandDisclaimerAccepted общий для компании техника и через веб не сбрасывается, поэтому
 * Preconditions создают собственного техника с меткой прогона, его профиль "AA-900377 CAN" (визард с
 * ECM-файлом профиля техника A), принимают "Disclaimer" с "Don't show this again" (флаг = 1) и создают
 * CAN-команду "AA-900377 cmd".
 */
export class EcuProfileCanDisclaimerSavedPage extends EcuProfileCanDisclaimerCancelPage {
  /** Регистрация, вход и форма техника в той же вкладке браузера. */
  readonly signUp: GuestTechnicianRegistrationPage;

  /** Локаторы визарда "Create ECU Profile" в той же вкладке браузера. */
  readonly profileWizard: EcuProfileCreationPage;

  /** Отдельный контекст техника A, в котором скачивается ECM-файл. */
  private ecmSourceContext: BrowserContext | undefined;

  /** Id профиля "AA-900377 CAN" этого прогона. */
  savedCaseProfileId: number | undefined;

  /** Создана ли CAN-команда кейса (Cleanup удаляет только её). */
  private savedCaseCommandCreated = false;

  /**
   * Связывает страницу кейса с помощниками регистрации и визарда создания профиля.
   * @param page Страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCanDisclaimerCancelPage>[0]) {
    super(page);
    this.signUp = new GuestTechnicianRegistrationPage(page, registration.readEnv('WEB_BASE_URL'));
    this.profileWizard = new EcuProfileCreationPage(page);
  }

  /**
   * Находит чекбокс "Don't show this again" окна "Disclaimer" (кликабельный компонент).
   * @returns Локатор компонента чекбокса.
   */
  get rememberDisclaimerCheckBox(): Locator {
    return this.page.locator('app-disclaimer-modal .dontShow app-check-box');
  }

  /**
   * Находит модальное окно "Disclaimer" целиком (любой его элемент).
   * @returns Локатор содержимого окна.
   */
  get disclaimerModalContent(): Locator {
    return this.page.locator(
      'app-disclaimer-modal .app-modal__content, app-disclaimer-modal app-modal-title',
    );
  }

  /**
   * Находит кнопку "New" панели папки Cal ID.
   * @returns Локатор кнопки.
   */
  get folderNewButton(): Locator {
    return this.page
      .locator('app-button-icon')
      .filter({ hasText: formatExactText(data.newButton) });
  }

  /**
   * Находит подсказку нового техника с кнопкой "Got it!" (перекрывает кнопки в шапке).
   * @returns Локатор кнопки подсказки.
   */
  get technicianHintButton(): Locator {
    return this.page.getByText(data.gotItHint, { exact: true });
  }

  /**
   * Скачивает ECM-файл профиля техника A в отдельном контексте браузера (только чтение).
   * @param browser Браузер теста.
   * @returns Байты файла F1112C67E.bin.
   */
  async readSourceEcmFile(browser: Browser): Promise<Buffer> {
    const context = await browser.newContext();
    this.ecmSourceContext = context;
    const source = new EcuProfileCanDisclaimerCancelPage(await context.newPage());
    await source.logIn();
    await source.restoreAccountPasswordMethod();
    // Корень Cal ID подгружается порциями: id источника берётся из полного списка API.
    const sourceId = await source.findSourceProfileId();
    await source.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/files`);
    const block = source.page.locator('app-panel-body').filter({
      has: source.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await source.click(block.locator('.download-link'));
    await source.fill(source.modalPasswordInput, registration.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    const download = await source.confirmDownload(
      data.api.passwordSecret,
      data.slowResponseTimeoutMs,
    );
    const buffer =
      await test.step(`Прочитать скачанный файл [файл=${data.ecmFileName}]`, async () =>
        readFile(await download.path()));
    await source.deleteDownloadedFiles();
    await this.closeEcmSourceContext();
    return buffer;
  }

  /**
   * Закрывает отдельный контекст техника A, если он открыт.
   */
  async closeEcmSourceContext(): Promise<void> {
    const context = this.ecmSourceContext;
    if (!context) return;
    this.ecmSourceContext = undefined;
    await test.step(`Закрыть контекст техника A [назначение=${'ECM-файл'}]`, () => context.close());
  }

  /**
   * Регистрирует свободный адрес кейса, подтверждает его по письму и входит в него.
   * @returns Email собственного техника.
   */
  async registerOwnLogin(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(attempt);
      const code = await this.signUp.submitLogin(email);
      if (code !== registration.loginCodes.unknownEmail) continue;
      await this.signUp.registerEmail(email);
      await this.signUp.confirmEmail(email);
      // Стенд применяет подтверждение не мгновенно: первый вход может ещё вернуть 401.0.6.
      await test.step(`Дождаться входа подтверждённого логина [код=${registration.loginCodes.ok}]`, async () => {
        await expect
          .poll(() => this.signUp.submitLogin(email), {
            timeout: data.slowResponseTimeoutMs,
            intervals: [data.loginRetryIntervalMs],
          })
          .toBe(registration.loginCodes.ok);
      });
      return email;
    }
    throw new Error(`Нет свободного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Создаёт аккаунт техника: "Access now" в TECHNICIAN и форма "Fill in to complete the registration"
   * с "Name displayed" (остальные поля необязательны).
   */
  async createOwnTechnician(): Promise<void> {
    const form = this.signUp;
    await form.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов появляются после неё.
    await this.waitFor(form.storeLinks.first());
    await this.click(form.technicianAccessNowButton);
    // После "Access now" стенд идёт через "/" и создаёт гостевого техника дольше тайм-аута метода.
    await form.waitForRoute(data.routes.customers);
    await form.openRoute(data.routes.technicianCreate);
    await this.fill(form.nameInput, data.technicianName);
    await form.waitForClickDelay();
    const confirmed = this.startStandResponseWait('POST', data.api.confirmTechnician);
    await this.click(form.submitButton);
    const response = await confirmed();
    await this.checkEqual(response.ok(), true, 'создание аккаунта техника принято стендом');
    await test.step(`Дождаться аккаунта техника [роль=${registration.roles.technician}]`, async () => {
      await expect
        .poll(async () => (await form.readAccountRoles()).includes(registration.roles.technician), {
          timeout: data.slowResponseTimeoutMs,
        })
        .toBe(true);
    });
  }

  /**
   * Закрывает подсказку нового техника "Got it!", если она показана.
   */
  async closeTechnicianHint(): Promise<void> {
    if (await this.technicianHintButton.isVisible()) await this.click(this.technicianHintButton);
  }

  /**
   * Выбирает ECM-файл в шаге "3. Upload binary files" и дожидается проверки файла стендом.
   * @param buffer Байты ECM-файла.
   */
  async selectEcmFile(buffer: Buffer): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.slowResponseTimeoutMs });
    const validated = this.startStandResponseWait('POST', data.api.validateEcm);
    await this.click(this.profileWizard.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.profileWizard.oemNoRadio);
  }

  /**
   * Создаёт профиль "AA-900377 CAN" в папке Cal ID: "New" → "Create ECU Profile", имя, ECM-файл,
   * OEM "No", "No configuration", DRAFT без "Open in Editor", "Create".
   * @param ecmFile Байты ECM-файла профиля техника A.
   * @returns Id созданного профиля.
   */
  async createOwnProfile(ecmFile: Buffer): Promise<number> {
    const wizard = this.profileWizard;
    await this.openRoute(data.routes.publicFolder);
    await this.waitFor(this.folderNewButton);
    await this.closeTechnicianHint();
    await wizard.trackMapConfigs();
    await this.click(this.folderNewButton);
    await this.click(this.getMenuItem(data.createProfileOption));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.review));
    await wizard.waitForMapConfigs();
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.name));
    await this.fill(wizard.activeStep.locator('input[formcontrolname="name"]'), data.profileName);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.upload));
    await this.selectEcmFile(ecmFile);
    await this.click(wizard.oemNoRadio.locator('label'));
    await this.checkClass(wizard.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.configuration));
    await this.click(wizard.noConfigurationItem);
    await this.checkClass(wizard.noConfigurationItem, /\bcheck\b/);
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.details));
    await this.click(wizard.getActiveButton('Next'));
    await this.checkText(wizard.activeTitle, formatExactText(data.stepTitles.createAs));
    if (await wizard.openInEditorBox.locator('.icon.checked').count())
      await this.click(wizard.openInEditorBox);
    await this.checkElementCount(wizard.openInEditorBox.locator('.icon.checked'), 0);
    const created = this.startPrefixResponseWait('POST', data.api.createProfile);
    await this.click(wizard.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    return ((await response.json()) as { id: number }).id;
  }

  /**
   * Открывает вкладку CAN-команд и принимает "Disclaimer" с "Don't show this again" (флаг компании = 1).
   */
  async confirmDisclaimerRemembered(): Promise<void> {
    await this.click(this.canCommandsTab);
    await this.checkText(this.disclaimerTitle, data.disclaimerTitle);
    await this.click(this.rememberDisclaimerCheckBox);
    await this.checkCheckbox(this.dontShowInput);
    const accepted = this.startStandResponseWait('PUT', data.api.acceptDisclaimer);
    await this.click(this.disclaimerConfirmButton);
    const response = await accepted();
    await this.checkEqual(response.ok(), true, 'принятие disclaimer принято стендом');
    await this.waitFor(this.addCommandButton);
  }

  /**
   * Выполняет Preconditions: собственный техник, профиль "AA-900377 CAN" с одной командой
   * "AA-900377 cmd", флаг компании CanCommandDisclaimerAccepted = 1, стартовая вкладка INFO профиля.
   * @param browser Браузер теста (отдельный контекст техника A для ECM-файла).
   */
  async prepareCanDisclaimerSavedCase(browser: Browser): Promise<void> {
    this.preparationStage = 'ECM-файл техника A';
    const ecmFile = await this.readSourceEcmFile(browser);
    this.preparationStage = 'регистрация собственного техника';
    await this.registerOwnLogin();
    this.preparationStage = 'аккаунт техника';
    await this.createOwnTechnician();
    this.preparationStage = 'профиль AA-900377 CAN';
    this.savedCaseProfileId = await this.createOwnProfile(ecmFile);
    await this.openDraftProfileInfo(this.savedCaseProfileId);
    this.preparationStage = 'флаг CanCommandDisclaimerAccepted = 1';
    await this.confirmDisclaimerRemembered();
    this.preparationStage = 'команда AA-900377 cmd';
    await this.removeTransferredCommands();
    await this.createCaseCommand(data.command);
    this.savedCaseCommandCreated = true;
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'стартовая вкладка INFO';
    await this.openDraftProfileInfo(this.savedCaseProfileId);
    await this.checkText(this.canCommandsTab, data.canTabText);
    await this.checkEqual(
      await this.readDisclaimerAcceptedFlag(),
      data.flagAccepted,
      'CanCommandDisclaimerAccepted компании до шага',
    );
  }

  /**
   * Cleanup: удаляет CAN-команду кейса на вкладке CAN-команд профиля.
   */
  async removeSavedCaseCommand(): Promise<void> {
    if (!this.savedCaseCommandCreated || this.savedCaseProfileId === undefined) return;
    // Прямой переход по адресу /can-commands иногда оставляет вкладку INFO: вкладка открывается кликом.
    await this.openDraftProfileInfo(this.savedCaseProfileId);
    await this.openCanCommandsTab();
    const row = this.getCommandRow(data.command.name);
    await this.waitFor(row);
    await this.removeCommandRow(row);
    await this.checkElementCount(row, 0);
    this.savedCaseCommandCreated = false;
  }

  /**
   * Сценарий AA-900377-001: открыть вкладку "CAN COMMANDS (1)" со вкладки INFO.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanDisclaimerSaved({
    canDisclaimerSavedPage: page,
    expectedResult,
  }: CanDisclaimerSavedFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (1)".
    await page.click(page.canCommandsTab);

    // Проверка 1.1: вкладка "CAN COMMANDS (1)" открывается.
    await page.checkText(page.activeProfileTab, data.canTabText, data.expected.tabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.savedCaseProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.tabOpened,
    );
    await page.checkVisibility(page.getCommandRow(data.command.name), data.expected.tabOpened);

    // Проверка 1.2: модальное окно "Disclaimer" не отображается.
    await page.checkElementCount(page.disclaimerConfirmButton, 0, data.expected.noDisclaimer);
    await page.checkElementCount(page.disclaimerModalContent, 0, expectedResult);
  }
}

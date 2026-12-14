import { expect, test, type Browser, type BrowserContext, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_CAN_DISCLAIMER_REMEMBER as data } from '../testdata/ecuProfileCanDisclaimerRemember.w8.js';
import { GUEST_TECHNICIAN_REGISTRATION as registration } from '../testdata/guestTechnicianRegistration.w8.js';
import { EcuProfileCanDisclaimerCancelPage } from './EcuProfileCanDisclaimerCancelPage.w8.js';
import { EcuProfileCreateWizardPage } from './EcuProfileCreateWizardPage.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w8-1.js';

type CanDisclaimerRememberFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDisclaimerRememberFixtures.w8.js').test>[2]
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
 * "Accept" с включённым "Don't show this again" в окне "Disclaimer" (AA-900376-001).
 * Флаг CanCommandDisclaimerAccepted общий для компании техника и через веб не сбрасывается, поэтому
 * Preconditions создают собственного техника с меткой прогона (своя компания с флагом 0), его профиль
 * "AA-900376 CAN" (визард с ECM-файлом профиля техника A) и CAN-команду "AA-900376 cmd".
 */
export class EcuProfileCanDisclaimerRememberPage extends EcuProfileCanDisclaimerCancelPage {
  /** Регистрация, вход и форма техника в той же вкладке браузера. */
  readonly registrant: GuestTechnicianRegistrationPage;

  /** Локаторы визарда "Create ECU Profile" в той же вкладке браузера. */
  readonly creator: EcuProfileCreateWizardPage;

  /** Отдельный контекст техника A, в котором скачивается ECM-файл. */
  private sourceContext: BrowserContext | undefined;

  /** Id профиля "AA-900376 CAN" этого прогона. */
  ownProfileId: number | undefined;

  /** Создана ли CAN-команда кейса (Cleanup удаляет только её). */
  private ownCommandCreated = false;

  /**
   * Связывает страницу кейса с помощниками регистрации и визарда создания профиля.
   * @param page Страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCanDisclaimerCancelPage>[0]) {
    super(page);
    this.registrant = new GuestTechnicianRegistrationPage(
      page,
      registration.readEnv('WEB_BASE_URL'),
    );
    this.creator = new EcuProfileCreateWizardPage(page);
  }

  /**
   * Находит чекбокс "Don't show this again" окна "Disclaimer" (кликабельный компонент).
   * @returns Локатор компонента чекбокса.
   */
  get dontShowCheckBox(): Locator {
    return this.page.locator('app-disclaimer-modal .dontShow app-check-box');
  }

  /**
   * Находит кнопку "New" панели папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newItemButton(): Locator {
    return this.page
      .locator('app-button-icon')
      .filter({ hasText: formatExactText(data.newButton) });
  }

  /**
   * Находит подсказку нового техника с кнопкой "Got it!" (перекрывает кнопки в шапке).
   * @returns Локатор кнопки подсказки.
   */
  get gotItButton(): Locator {
    return this.page.getByText(data.gotItHint, { exact: true });
  }

  /**
   * Скачивает ECM-файл профиля техника A в отдельном контексте браузера (только чтение).
   * @param browser Браузер теста.
   * @returns Байты файла F1112C67E.bin.
   */
  async readSourceEcmFile(browser: Browser): Promise<Buffer> {
    const context = await browser.newContext();
    this.sourceContext = context;
    const source = new EcuProfileCanDisclaimerCancelPage(await context.newPage());
    await source.logIn();
    await source.restoreAccountPasswordMethod();
    // Корень Cal ID подгружается порциями: строка источника догружается прокруткой списка.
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
    await this.closeSourceContext();
    return buffer;
  }

  /**
   * Закрывает отдельный контекст техника A, если он открыт.
   */
  async closeSourceContext(): Promise<void> {
    const context = this.sourceContext;
    if (!context) return;
    this.sourceContext = undefined;
    await test.step(`Закрыть контекст техника A [назначение=${'ECM-файл'}]`, () => context.close());
  }

  /**
   * Регистрирует свободный адрес кейса, подтверждает его по письму и входит в него.
   * @returns Email собственного техника.
   */
  async registerCaseLogin(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(attempt);
      const code = await this.registrant.submitLogin(email);
      if (code !== registration.loginCodes.unknownEmail) continue;
      await this.registrant.registerEmail(email);
      await this.registrant.confirmEmail(email);
      // Стенд применяет подтверждение не сразу: вход повторяется, пока код равен "не подтверждён".
      let loginCode = '';
      await test.step(`Дождаться входа подтверждённым логином [ожидание_мс=${data.slowResponseTimeoutMs}]`, async () => {
        await expect
          .poll(
            async () => {
              loginCode = await this.registrant.submitLogin(email);
              return loginCode;
            },
            { timeout: data.slowResponseTimeoutMs, intervals: [5_000] },
          )
          .not.toBe(registration.loginCodes.unconfirmed);
      });
      await this.checkEqual(
        loginCode,
        registration.loginCodes.ok,
        'код входа подтверждённого логина кейса',
      );
      return email;
    }
    throw new Error(`Нет свободного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Создаёт аккаунт техника: "Access now" в TECHNICIAN и форма "Fill in to complete the registration"
   * с "Name displayed" (остальные поля необязательны).
   */
  async createCaseTechnician(): Promise<void> {
    const form = this.registrant;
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
  async closeNewTechnicianHint(): Promise<void> {
    if (await this.gotItButton.isVisible()) await this.click(this.gotItButton);
  }

  /**
   * Выбирает ECM-файл в шаге "3. Upload binary files" и дожидается проверки файла стендом.
   * @param buffer Байты ECM-файла.
   */
  async selectEcmFile(buffer: Buffer): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.slowResponseTimeoutMs });
    const validated = this.startStandResponseWait('POST', data.api.validateEcm);
    await this.click(this.creator.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.creator.oemNoRadio);
  }

  /**
   * Создаёт профиль "AA-900376 CAN" в папке Cal ID: "New" → "Create ECU Profile", имя, ECM-файл,
   * OEM "No", "No configuration", DRAFT без "Open in Editor", "Create".
   * @param ecmFile Байты ECM-файла профиля техника A.
   * @returns Id созданного профиля.
   */
  async createCaseProfile(ecmFile: Buffer): Promise<number> {
    const wizard = this.creator;
    // У только что созданного техника кнопка "New" иногда не отрисовывается до перезагрузки папки.
    await test.step(`Дождаться кнопки New в папке Cal ID [путь=${data.routes.publicFolder}]`, async () => {
      await expect(async () => {
        await this.openRoute(data.routes.publicFolder);
        await this.closeNewTechnicianHint();
        await this.waitFor(this.newItemButton);
      }).toPass({ timeout: data.slowResponseTimeoutMs });
    });
    await this.closeNewTechnicianHint();
    await wizard.trackMapConfigs();
    await this.click(this.newItemButton);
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
   * Выполняет Preconditions: собственный техник, профиль "AA-900376 CAN" с командой "AA-900376 cmd",
   * флаг компании равен 0, вкладка INFO профиля с открытым окном "Disclaimer".
   * @param browser Браузер теста (отдельный контекст техника A для ECM-файла).
   */
  async prepareCanDisclaimerRememberCase(browser: Browser): Promise<void> {
    this.preparationStage = 'ECM-файл техника A';
    const ecmFile = await this.readSourceEcmFile(browser);
    this.preparationStage = 'регистрация собственного техника';
    await this.registerCaseLogin();
    this.preparationStage = 'аккаунт техника';
    await this.createCaseTechnician();
    this.preparationStage = 'профиль AA-900376 CAN';
    this.ownProfileId = await this.createCaseProfile(ecmFile);
    await this.openDraftProfileInfo(this.ownProfileId);
    this.preparationStage = 'флаг CanCommandDisclaimerAccepted = 0';
    await this.checkEqual(
      await this.readDisclaimerAcceptedFlag(),
      data.flagNotAccepted,
      'CanCommandDisclaimerAccepted компании до шага',
    );
    this.preparationStage = 'команда AA-900376 cmd';
    await this.openCanCommandsTab();
    await this.removeTransferredCommands();
    await this.createCaseCommand(data.command);
    this.ownCommandCreated = true;
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'вкладка INFO и окно Disclaimer';
    await this.openDraftProfileInfo(this.ownProfileId);
    await this.click(this.canCommandsTab);
    await this.checkText(this.disclaimerTitle, data.disclaimerTitle);
    await this.checkCheckbox(this.dontShowInput, { not: true });
  }

  /**
   * Cleanup: удаляет CAN-команду кейса на вкладке CAN-команд профиля.
   */
  async removeCaseCommand(): Promise<void> {
    if (!this.ownCommandCreated || this.ownProfileId === undefined) return;
    if (await this.disclaimerCancelButton.isVisible()) {
      await this.click(this.disclaimerCancelButton);
      await this.waitFor(this.disclaimerTitle, 'detached');
    }
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.ownProfileId}/can-commands`);
    await this.confirmDisclaimerIfShown();
    const row = this.getCommandRow(data.command.name);
    await this.waitFor(row);
    await this.removeCommandRow(row);
    await this.checkElementCount(row, 0);
    this.ownCommandCreated = false;
  }

  /**
   * Сценарий AA-900376-001: установить "Don't show this again" и нажать "Accept".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanDisclaimerRemember({
    canDisclaimerRememberPage: page,
    expectedResult,
  }: CanDisclaimerRememberFixtures): Promise<void> {
    // Шаг 1: установить чекбокс "Don't show this again".
    await page.click(page.dontShowCheckBox);

    // Проверка 1.1: чекбокс отображается включённым.
    await page.checkCheckbox(page.dontShowInput, {}, data.expected.checked);
    await page.checkElementCount(
      page.dontShowCheckBox.locator('.icon.checked'),
      1,
      data.expected.checked,
    );

    // Шаг 2: нажать "Accept".
    const accepted = page.startStandResponseWait('PUT', data.api.acceptDisclaimer);
    await page.click(page.disclaimerConfirmButton);

    // Проверка 2.1: окно закрывается, открывается вкладка "CAN COMMANDS (1)".
    await page.checkElementCount(page.disclaimerTitle, 0, data.expected.tabOpened);
    await page.checkText(page.activeProfileTab, data.canTabText, data.expected.tabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.ownProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.tabOpened,
    );
    await page.checkElementCount(page.canCommandRows, 1, data.expected.tabOpened);

    // Проверка 2.2: CanCommandDisclaimerAccepted компании становится равным 1.
    await accepted().catch(() => undefined);
    await page.checkEqual(
      await page.readDisclaimerAcceptedFlag(data.canTabText),
      data.flagAccepted,
      'CanCommandDisclaimerAccepted компании после Accept',
      expectedResult,
    );
  }
}

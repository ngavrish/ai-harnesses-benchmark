import { test, type Download, type Locator, type Page } from '@playwright/test';
import { stat } from 'node:fs/promises';
import { ECU_PROFILE_BINARY_DOWNLOAD as data } from '../testdata/ecuProfileBinaryDownload.w5.js';
import { WebPageObject } from './WebPageObject.w7-1.js';

type BinaryDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileBinaryDownloadFixtures.w2.w7-1.js').test>[2]
>[0];

type BinaryDownloadMethod = keyof typeof data.methods;

/** Учётная запись техника: имя переменной окружения адреса (для отчёта), адрес и пароль. */
export type TechnicianAccount = { envName: string; email: string; password: string };

/** Вкладка "BINARIES & CONFIGURATIONS" ECU-профиля, окно подтверждения скачивания и настройка способа подтверждения. */
export class EcuProfileBinaryDownloadPage extends WebPageObject {
  private readonly downloads: Download[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит блок "ECM CALIBRATION FILE" на вкладке бинарных файлов профиля.
   * @returns Локатор панели калибровочного файла ECM.
   */
  get ecmCalibrationPanel(): Locator {
    return this.page.locator('app-panel.panel-calibration').filter({
      has: this.page.locator('app-panel-header').filter({ hasText: data.calibrationBlockTitle }),
    });
  }

  /**
   * Находит ссылку "Download" в блоке "ECM CALIBRATION FILE".
   * @returns Локатор ссылки скачивания ECM-файла.
   */
  get ecmDownloadLink(): Locator {
    return this.ecmCalibrationPanel.locator('.file-name .download-link');
  }

  /**
   * Находит имя ECM-файла в блоке "ECM CALIBRATION FILE".
   * @returns Локатор строки с именем файла.
   */
  get ecmFileName(): Locator {
    return this.ecmCalibrationPanel.locator('.file-name');
  }

  /**
   * Находит модальное окно подтверждения скачивания.
   * @returns Локатор компонента app-download-confirmation-modal.
   */
  get confirmationModal(): Locator {
    return this.page.locator('app-download-confirmation-modal');
  }

  /**
   * Находит заголовок модального окна подтверждения скачивания.
   * @returns Локатор заголовка окна.
   */
  get modalTitle(): Locator {
    return this.confirmationModal.locator('app-modal-title .title');
  }

  /**
   * Находит подпись поля ввода в модальном окне.
   * @returns Локатор подписи поля ("Password" или "Download protection code").
   */
  get modalFieldLabel(): Locator {
    return this.confirmationModal.locator('form app-pair-key');
  }

  /**
   * Находит поле пароля аккаунта в модальном окне.
   * @returns Локатор поля Password.
   */
  get modalPasswordInput(): Locator {
    return this.confirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит поле кода защиты в модальном окне.
   * @returns Локатор поля Download protection code.
   */
  get modalProtectionCodeInput(): Locator {
    return this.confirmationModal.locator('input[name="protectionCode"]');
  }

  /**
   * Находит кнопку "Confirm" модального окна.
   * @returns Локатор кнопки подтверждения.
   */
  get modalConfirmButton(): Locator {
    return this.confirmationModal.locator('app-modal-footer app-button').filter({
      hasText: /^\s*Confirm\s*$/,
    });
  }

  /**
   * Находит значение настройки "Binary file download" на странице Technician App Information.
   * @returns Локатор содержимого пары "Binary file download".
   */
  get binaryDownloadSetting(): Locator {
    return this.page
      .locator('app-information app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.binaryDownloadLabel }) })
      .locator('app-pair-content');
  }

  /**
   * Находит кнопку 3dot в блоке OVERVIEW страницы Technician App Information.
   * @returns Локатор контекстного меню блока OVERVIEW.
   */
  get overviewMenuButton(): Locator {
    return this.page
      .locator('app-information app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: /^\s*Overview\s*$/i }) })
      .locator('app-panel-action-bar app-context-menu');
  }

  /**
   * Находит пункт "Edit information" открытого меню блока OVERVIEW.
   * @returns Локатор пункта меню.
   */
  get editInformationOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.editInformationOption });
  }

  /**
   * Находит форму редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит переключатель способа подтверждения скачивания на странице редактирования.
   * @param method Способ подтверждения из данных кейса.
   * @returns Локатор переключателя.
   */
  getMethodRadio(method: BinaryDownloadMethod): Locator {
    return this.editForm
      .locator('app-radio.method-radio')
      .filter({ hasText: data.methods[method] });
  }

  /**
   * Находит поле формы редактирования по атрибуту name.
   * @param name Значение атрибута name поля.
   * @returns Локатор поля ввода.
   */
  getEditInput(name: 'name' | 'password' | 'protectionCode' | 'confirmationCode'): Locator {
    return this.editForm.locator(`input[name="${name}"]`);
  }

  /**
   * Находит кнопку "Save" формы редактирования.
   * @returns Локатор кнопки сохранения.
   */
  get saveButton(): Locator {
    return this.editForm.locator('app-button.save-button');
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет вход техником (по умолчанию техником A) и выбирает портал TECHNICIAN.
   * @param account Учётная запись: имя переменной окружения адреса, адрес и пароль.
   */
  async logIn(account?: TechnicianAccount): Promise<void> {
    const { baseUrl } = data.credentials;
    const { envName, email, password } = account ?? {
      envName: 'TECH_A_EMAIL',
      email: data.credentials.email,
      password: data.credentials.password,
    };
    await test.step(`Открыть форму входа [учётная_запись=${envName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Выполняет Preconditions: вход и настройка "Using EZ LYNK account password".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.restoreAccountPasswordMethod();
    await this.checkText(this.binaryDownloadSetting, data.methods.accountPassword);
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECM only" на вкладке PUBLIC.
   */
  async openBinariesTab(): Promise<void> {
    await this.openRoute(
      `/wp/ecuProfile/list/public/${data.calId}/profile/${data.profileId}/files`,
    );
    await this.checkTitle(this.page, new RegExp(`^${data.profileName} - `));
    await this.checkTextContains(this.ecmFileName, data.ecmFileName);
  }

  /**
   * Открывает страницу Technician App Information и дожидается значения "Binary file download".
   */
  async openSettings(): Promise<void> {
    await this.openRoute(data.routes.settings);
    await this.waitFor(this.binaryDownloadSetting);
  }

  /**
   * Через 3dot блока OVERVIEW открывает "Edit information" и дожидается загрузки формы.
   */
  async openEditInformation(): Promise<void> {
    await this.click(this.overviewMenuButton);
    await this.click(this.editInformationOption);
    await this.checkUrl(this.page, new RegExp(`${data.routes.settingsEdit}$`));
    await this.waitFor(this.getEditInput('name'));
  }

  /**
   * Нажимает "Save" формы и дожидается сохранения и возврата на страницу OVERVIEW.
   * @param method Способ подтверждения, который должен отобразиться после сохранения.
   */
  async saveEditInformation(method: BinaryDownloadMethod): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings &&
        response.ok(),
    );
    await this.click(this.saveButton);
    await saved;
    await this.checkUrl(this.page, new RegExp(`${data.routes.settings}$`));
    await this.checkText(this.binaryDownloadSetting, data.methods[method]);
  }

  /**
   * Включает "Using download protection code" с паролем {{TEST_PASSWORD}} и кодом 900349.
   */
  async enableProtectionCodeMethod(): Promise<void> {
    await this.openSettings();
    await this.openEditInformation();
    await this.click(this.getMethodRadio('protectionCode'));
    await this.fill(this.getEditInput('password'), data.credentials.testPassword, {
      sensitive: true,
    });
    await this.fill(this.getEditInput('protectionCode'), data.protectionCode, { sensitive: true });
    await this.fill(this.getEditInput('confirmationCode'), data.protectionCode, {
      sensitive: true,
    });
    await this.saveEditInformation('protectionCode');
  }

  /**
   * Возвращает "Using EZ LYNK account password" с кодом защиты 900349, если включён код защиты.
   */
  async restoreAccountPasswordMethod(): Promise<void> {
    await this.openSettings();
    await this.waitFor(this.binaryDownloadSetting.filter({ hasText: /\S/ }));
    const current = (await this.binaryDownloadSetting.innerText()).trim();
    if (current === data.methods.accountPassword) return;
    await this.openEditInformation();
    await this.click(this.getMethodRadio('accountPassword'));
    await this.fill(this.getEditInput('protectionCode'), data.protectionCode, { sensitive: true });
    await this.saveEditInformation('accountPassword');
  }

  /**
   * Нажимает "Confirm" окна и дожидается подтверждения секрета и начала скачивания файла.
   * @param secretPath Путь API проверки пароля или кода защиты.
   * @param downloadTimeoutMs Сколько ждать начала скачивания после подтверждения.
   * @returns Скачивание, начатое после подтверждения.
   */
  async confirmDownload(
    secretPath: string,
    downloadTimeoutMs: number = data.loginTimeoutMs,
  ): Promise<Download> {
    // Скачивание попадает в список уборки сразу, даже если ожидание ответа API упадёт.
    const pendingDownload = this.page
      .waitForEvent('download', { timeout: downloadTimeoutMs })
      .then((download) => {
        this.downloads.push(download);
        return download;
      });
    // Ошибка ожидания всплывёт в await ниже; здесь только не даём ей стать необработанной.
    pendingDownload.catch(() => undefined);
    const confirmed = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === secretPath &&
        response.ok(),
    );
    await this.click(this.modalConfirmButton);
    await confirmed;
    const download = await test.step(`Дождаться скачивания файла [файл=${data.ecmFileName}]`, () =>
      pendingDownload);
    return download;
  }

  /**
   * Читает размер скачанного файла после завершения скачивания.
   * @param download Скачивание, начатое после подтверждения.
   * @returns Размер файла в байтах.
   */
  async readDownloadSize(download: Download): Promise<number> {
    return test.step(`Прочитать размер скачанного файла [файл=${download.suggestedFilename()}]`, async () =>
      (await stat(await download.path())).size);
  }

  /**
   * Удаляет файлы, скачанные в ходе теста.
   */
  async deleteDownloadedFiles(): Promise<void> {
    for (const download of this.downloads.splice(0)) await download.delete();
  }

  /**
   * Сценарий AA-900349-001: скачивание ECM-файла с паролем аккаунта, затем с кодом защиты.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBinaryDownload({
    binaryDownloadPage: page,
    expectedResult,
  }: BinaryDownloadFixtures): Promise<void> {
    const fileNamePattern = new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`);
    await page.openBinariesTab();

    // Шаг 1: Download в блоке "ECM CALIBRATION FILE".
    await page.click(page.ecmDownloadLink);
    await page.checkText(page.modalTitle, data.modalTitle, data.expected.modalOpened);
    await page.checkText(page.modalFieldLabel, data.passwordLabel, data.expected.fieldShown);
    await page.checkVisibility(page.modalPasswordInput);
    // Шаг 2: пароль тестового аккаунта.
    await page.fill(page.modalPasswordInput, data.credentials.testPassword, { sensitive: true });
    // Шаг 3: Confirm.
    const passwordDownload = await page.confirmDownload(data.api.passwordSecret);
    await page.checkElementCount(page.confirmationModal, 0, data.expected.downloaded);
    await page.checkPattern(
      passwordDownload.suggestedFilename(),
      fileNamePattern,
      'имя файла после подтверждения паролем',
      data.expected.downloaded,
    );
    await page.checkMinimum(
      await page.readDownloadSize(passwordDownload),
      1,
      'размер файла после подтверждения паролем',
    );

    // Шаг 4: те же шаги при настройке "Using download protection code".
    await page.enableProtectionCodeMethod();
    await page.openBinariesTab();
    await page.click(page.ecmDownloadLink);
    await page.checkText(page.modalTitle, data.modalTitle, data.expected.modalOpened);
    await page.checkText(page.modalFieldLabel, data.protectionCodeLabel, data.expected.fieldShown);
    await page.checkVisibility(page.modalProtectionCodeInput, data.expected.protectionCodeVariant);
    await page.fill(page.modalProtectionCodeInput, data.protectionCode, { sensitive: true });
    const protectionCodeDownload = await page.confirmDownload(data.api.protectionCodeSecret);
    await page.checkElementCount(page.confirmationModal, 0, data.expected.protectionCodeVariant);
    await page.checkMinimum(
      await page.readDownloadSize(protectionCodeDownload),
      1,
      'размер файла после подтверждения кодом защиты',
    );
    await page.checkPattern(
      protectionCodeDownload.suggestedFilename(),
      fileNamePattern,
      'имя файла после подтверждения кодом защиты',
      expectedResult,
    );
  }
}

import { expect, test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_ADD_DETAILS as data } from '../testdata/ecuProfileAddDetails.w8.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type AddDetailsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddDetailsFixtures.w8.js').test>[2]
>[0];

type RateRecord = { id: number; name: string; description: string | null };

type MapConfigsWindow = { aa900415MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Шаг "5. Add details" визарда "Add ECU Profile" и подготовка кейса AA-900415-001:
 * визард доводится до шага 5 с не-OEM ECM-файлом "AAT-REAL ECMTCM 1" и "No configuration".
 * Только действия пользователя в UI: рейт-теги аккаунта берутся из ответа, который запросило само
 * приложение, профиль-источник ищется прокруткой своей строки в папке Cal ID.
 */
export class EcuProfileAddDetailsPage extends EcuProfileCanCommandBasePage {
  /** Рейт-теги аккаунта из ответа стенда на запрос приложения. */
  private accountRates: RateRecord[] = [];

  /** Ответ стенда со списком рейт-тегов, который запросило приложение. */
  private ratesBody: Promise<RateRecord[]> | undefined;

  /** Скачанный ECM-файл профиля-источника. */
  protected ecmDownload: Download | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  protected sessionReady = false;

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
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
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага по тексту.
   * @param text Текст кнопки ("Next").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага 3.
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?".
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит пункт "No configuration" списка ECM CONFIGURATION.
   * @returns Локатор пункта списка.
   */
  get noConfigurationItem(): Locator {
    return this.activeStep.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит поле "Choose rate tag" шага "5. Add details".
   * @returns Локатор компонента дропдауна рейт-тегов.
   */
  get rateDropdown(): Locator {
    return this.activeStep.locator('app-ecu-profile-rate-dropdown');
  }

  /**
   * Находит контрол поля "Choose rate tag", открывающий и закрывающий дропдаун.
   * @returns Локатор контрола дропдауна.
   */
  get rateDropdownControl(): Locator {
    return this.rateDropdown.locator('app-dropdown-match-filter');
  }

  /**
   * Находит контейнер пунктов дропдауна рейт-тегов; открытый контейнер получает класс open.
   * @returns Локатор контейнера пунктов.
   */
  get rateItemsContainer(): Locator {
    return this.rateDropdown.locator('app-dropdown-items-container');
  }

  /**
   * Находит пункты дропдауна рейт-тегов.
   * @returns Локатор пунктов дропдауна.
   */
  get rateItems(): Locator {
    return this.rateItemsContainer.locator('app-dropdown-item');
  }

  /**
   * Находит пункт дропдауна рейт-тегов по точному имени тега.
   * @param name Имя рейт-тега.
   * @returns Локатор пункта дропдауна.
   */
  getRateItem(name: string): Locator {
    return this.rateItems.filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит заголовок поля шага "5. Add details".
   * @param title Заголовок поля из данных кейса.
   * @returns Локатор заголовка поля.
   */
  getFieldTitle(title: string): Locator {
    return this.activeStep
      .locator('app-modal-body-title .title')
      .filter({ hasText: formatExactText(title) });
  }

  /**
   * Находит поле ввода "Public description".
   * @returns Локатор многострочного поля.
   */
  get publicDescriptionInput(): Locator {
    return this.activeStep.locator('textarea[formcontrolname="description"]');
  }

  /**
   * Находит поле ввода "Private comments".
   * @returns Локатор многострочного поля.
   */
  get privateCommentsInput(): Locator {
    return this.activeStep.locator('textarea[formcontrolname="privateComments"]');
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор последней крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит заголовок окна удаления ECU-профиля.
   * @returns Локатор заголовка окна "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Ожидает HTTP-ответ на запрос приложения с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Подключает слушатель ответов страницы: запоминает последний успешный ответ стенда со списком
   * рейт-тегов, который запросило само приложение (при загрузке портала или визарда).
   */
  trackAccountRates(): void {
    this.page.on('response', (response) => {
      const { pathname } = new URL(response.url());
      if (pathname.toLowerCase() !== data.api.rates.toLowerCase() || !response.ok()) return;
      if (response.request().method() !== 'GET') return;
      const body = response.json() as Promise<RateRecord[]>;
      body.catch(() => undefined);
      this.ratesBody = body;
    });
  }

  /**
   * Дожидается ответа стенда со списком рейт-тегов, который запросило приложение.
   */
  async readAccountRates(): Promise<void> {
    await test.step(`Дождаться рейт-тегов аккаунта из ответа приложения [путь=${data.api.rates}]`, () =>
      expect.poll(() => this.ratesBody !== undefined, { timeout: data.ratesWaitMs }).toBe(true));
    this.accountRates = await (this.ratesBody as Promise<RateRecord[]>);
    if (this.accountRates.length < 2)
      throw new Error(`Аккаунту доступно меньше двух рейт-тегов: ${this.accountRates.length}`);
  }

  /**
   * Находит id профиля-источника файлов: открывает папку Cal ID у его строки и читает test-id строки.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    const row = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', row);
    const testId = await row.first().getAttribute('test-id');
    const id = Number(/ecu_profile_id_(\d+)/.exec(testId ?? '')?.[1]);
    if (!id) throw new Error(`Нет строки ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    return id;
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const sourceId = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC с кнопкой "Add ECU Profile" Cal ID кейса.
   */
  async openPublicCalIdTable(): Promise<void> {
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.waitFor(this.addProfileButton);
  }

  /**
   * Подключает в странице ожидание полной загрузки конфигураций карт Cal ID.
   * Шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900415MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(path))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, data.api.mapConfigs));
  }

  /**
   * Дожидается, пока страница прочитает тело ответа myEcuMapConfigs.
   */
  async waitForMapConfigs(): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900415MapConfigs));
  }

  /**
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser');
    const validated = this.startSlowResponseWait(
      data.api.validateEcm,
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.oemNoRadio);
  }

  /**
   * Нажимает кнопку шага и дожидается заголовка следующего шага; потерянный клик повторяется.
   * @param button Текст кнопки шага ("Next").
   * @param title Заголовок следующего шага.
   */
  async openWizardStep(button: string, title: string): Promise<void> {
    const next = this.activeTitle.filter({ hasText: formatExactText(title) });
    for (let attempt = 1; ; attempt += 1) {
      await this.click(this.getActiveButton(button));
      try {
        await this.waitFor(next);
        return;
      } catch (error) {
        if (attempt >= 3) throw error;
      }
    }
  }

  /**
   * Открывает визард "Add ECU Profile" и доводит его до шага "5. Add details":
   * имя с меткой прогона, ECM-файл с ответом "No" и "No configuration".
   */
  async openDetailsStep(): Promise<void> {
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openWizardStep('Next', data.stepTitles.name);

    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openWizardStep('Next', data.stepTitles.upload);

    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.openWizardStep('Next', data.stepTitles.configuration);

    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openWizardStep('Next', data.stepTitles.details);
    await this.waitFor(this.rateDropdownControl);
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, визард создания ECU-профиля
   * на шаге "5. Add details", рейт-теги аккаунта из ответа на запрос приложения.
   */
  async prepareAddDetailsCase(): Promise<void> {
    this.trackAccountRates();
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
    await this.openDetailsStep();
    await this.readAccountRates();
  }

  /**
   * Закрывает визард крестиком без создания профиля, если визард открыт.
   */
  async closeCreationWizard(): Promise<void> {
    if (!this.sessionReady) return;
    if (!(await this.wizardCloseButton.isVisible())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.creationWizard, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpAddDetailsCase(): Promise<void> {
    await cleanUpAll([() => this.closeCreationWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900415-001: дропдаун "Choose rate tag" показывает все рейт-теги аккаунта,
   * шаг "5. Add details" содержит три поля, "Next" открывает "6. Create as".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAddDetails({
    addDetailsPage: page,
    expectedResult,
  }: AddDetailsFixtures): Promise<void> {
    const { expected, fieldTitles } = data;
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));

    // Шаг 1: контрол поля "Choose rate tag".
    await page.click(page.rateDropdownControl);

    // 1.1: открыт дропдаун со всеми рейт-тегами аккаунта.
    await page.checkClass(page.rateItemsContainer, /\bopen\b/, expected.rateDropdown);
    await page.checkElementCount(page.rateItems, page.accountRates.length, expected.rateDropdown);
    for (const rate of page.accountRates)
      await page.checkElementCount(page.getRateItem(rate.name), 1, expected.rateDropdown);

    // 1.2: поля "Choose rate tag", "Public description" и "Private comments".
    for (const title of Object.values(fieldTitles))
      await page.checkVisibility(page.getFieldTitle(title), expected.detailsFields);
    await page.checkVisibility(
      [page.rateDropdownControl, page.publicDescriptionInput, page.privateCommentsInput],
      expected.detailsFields,
    );

    // Шаг 2: закрыть дропдаун повторным нажатием на контрол.
    await page.click(page.rateDropdownControl);
    await page.waitFor(page.rateItems.first(), 'hidden');

    // Шаг 3: Next; 3.1: шаг "6. Create as".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.createAs),
      expectedResult,
    );
  }
}

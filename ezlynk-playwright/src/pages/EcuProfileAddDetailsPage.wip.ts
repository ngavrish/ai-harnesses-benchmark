import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_ADD_DETAILS as data } from '../testdata/ecuProfileAddDetails.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type AddDetailsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddDetailsFixtures.js').test>[2]
>[0];

type RateRecord = { id: number; name: string; description: string | null };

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
 */
export class EcuProfileAddDetailsPage extends EcuProfileCreationPage {
  /** Рейт-теги аккаунта, которые стенд отдаёт технику A. */
  accountRates: RateRecord[] = [];

  /** Вход выполнен: без него уборка на стенде невозможна. */
  protected sessionReady = false;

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
   * Читает рейт-теги аккаунта через API стенда в сессии техника.
   */
  async readAccountRates(): Promise<void> {
    const path = data.api.rates;
    this.accountRates = await test.step(`Прочитать рейт-теги аккаунта [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Рейт-теги: HTTP ${response.status}`);
        return (await response.json()) as RateRecord[];
      }, path));
    if (this.accountRates.length < 2)
      throw new Error(`Аккаунту доступно меньше двух рейт-тегов: ${this.accountRates.length}`);
  }

  /**
   * Находит id профиля-источника файлов в полном списке корня PUBLIC через API стенда.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    const path = data.api.publicProfiles;
    const profiles = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        const body = (await response.json()) as { profiles?: Array<{ id: number; name: string }> };
        return body.profiles ?? [];
      }, path));
    const source = profiles.find((profile) => profile.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    return source.id;
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  override async saveEcmFile(): Promise<void> {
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
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, рейт-теги аккаунта,
   * визард создания ECU-профиля на шаге "5. Add details".
   */
  async prepareAddDetailsCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    await this.readAccountRates();
    await this.openPublicCalIdTable();
    await this.openDetailsStep();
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

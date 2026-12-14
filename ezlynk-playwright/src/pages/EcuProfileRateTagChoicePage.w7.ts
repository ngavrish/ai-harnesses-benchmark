import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_RATE_TAG_CHOICE as data } from '../testdata/ecuProfileRateTagChoice.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w7.js';

type RateTagChoiceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagChoiceFixtures.w7.js').test>[2]
>[0];

/** Рейт-тег из ответа GET /api/ecuProfileRates. */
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
 * Поле "Choose rate tag" шага "5. Add details" визарда "Add ECU Profile", окно "RATE SETTINGS"
 * вкладки INFO профиля "AAT-REAL ECMTCM 1" и подготовка кейса AA-900417-001.
 */
export class EcuProfileRateTagChoicePage extends EcuProfileCreationPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  protected sessionReady = false;

  /** Id профиля-источника "AAT-REAL ECMTCM 1". */
  private sourceProfileId: number | undefined;

  /** Id рейт-тега "Rate B". */
  private caseRateId: number | undefined;

  /** Исходное описание "Rate B" до Preconditions; пустая строка — описания не было. */
  private originalDescription: string | undefined;

  /**
   * Находит поле "Rate" вкладки INFO профиля.
   * @returns Локатор пары "Rate".
   */
  get infoRatePair(): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(data.rateLabel) }),
    });
  }

  /**
   * Находит плашку текущего рейт-тега на вкладке INFO.
   * @returns Локатор плашки рейт-тега.
   */
  get infoRateTag(): Locator {
    return this.infoRatePair.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит пункт "Rate B" открытого дропдауна рейт-тегов вкладки INFO.
   * @returns Локатор пункта.
   */
  get infoCaseRateItem(): Locator {
    return this.page.locator('.rates-container_opened .rate-item').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.caseRate) }),
    });
  }

  /**
   * Находит содержимое окна "RATE SETTINGS".
   * @returns Локатор содержимого окна.
   */
  get rateSettingsModal(): Locator {
    return this.page.locator('app-rate-settings-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Description" окна "RATE SETTINGS".
   * @returns Локатор поля ввода.
   */
  get rateDescriptionInput(): Locator {
    return this.rateSettingsModal.locator('input[name="description"]');
  }

  /**
   * Находит поле "Choose rate tag" шага "5. Add details".
   * @returns Локатор компонента дропдауна рейт-тегов.
   */
  get rateDropdown(): Locator {
    return this.activeStep.locator('app-ecu-profile-rate-dropdown');
  }

  /**
   * Находит контрол поля "Choose rate tag", открывающий дропдаун и показывающий выбранный тег.
   * @returns Локатор контрола дропдауна.
   */
  get rateDropdownControl(): Locator {
    return this.rateDropdown.locator('app-dropdown-match-filter');
  }

  /**
   * Находит контейнер пунктов дропдауна; открытый контейнер получает класс open.
   * @returns Локатор контейнера пунктов.
   */
  get rateItemsContainer(): Locator {
    return this.rateDropdown.locator('app-dropdown-items-container');
  }

  /**
   * Находит пункт "Rate B" дропдауна поля "Choose rate tag".
   * @returns Локатор пункта дропдауна.
   */
  get caseRateItem(): Locator {
    return this.rateItemsContainer.locator('app-dropdown-item').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.caseRate) }),
    });
  }

  /**
   * Находит имя выбранного рейт-тега в поле "Choose rate tag".
   * @returns Локатор имени рейт-тега.
   */
  get selectedRateName(): Locator {
    return this.rateDropdownControl.locator('app-rate-label app-rate-label-name');
  }

  /**
   * Находит описание выбранного рейт-тега в поле "Choose rate tag".
   * @returns Локатор текста описания.
   */
  get selectedRateDescription(): Locator {
    return this.rateDropdownControl.locator(
      'app-rate-label app-rate-label-description .truncated-text-inner',
    );
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Читает GET-ответ стенда в сессии техника.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  async readApi(path: string): Promise<unknown> {
    return test.step(`Прочитать данные стенда [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный ответ.
        const separator = url.includes('?') ? '&' : '?';
        const response = await fetch(`${url}${separator}t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        return (await response.json()) as unknown;
      }, path));
  }

  /**
   * Читает рейт-тег "Rate B" стенда.
   * @returns Рейт-тег кейса.
   */
  async readCaseRate(): Promise<RateRecord> {
    const rates = (await this.readApi(data.api.rates)) as RateRecord[];
    const rate = rates.find((item) => item.name === data.caseRate);
    if (!rate) throw new Error(`Нет рейт-тега ${data.caseRate} в ${data.api.rates}`);
    return rate;
  }

  /**
   * Находит id профиля-источника в полном списке корня PUBLIC.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    if (this.sourceProfileId !== undefined) return this.sourceProfileId;
    const body = (await this.readApi(data.api.publicProfiles)) as {
      profiles?: Array<{ id: number; name: string }>;
    };
    const source = (body.profiles ?? []).find((item) => item.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.sourceProfileId = source.id;
    return source.id;
  }

  /**
   * Записывает исходное описание "Rate B"; описание кейса от прерванного прогона считается пустым.
   */
  async recordOriginalDescription(): Promise<void> {
    const rate = await this.readCaseRate();
    this.caseRateId = rate.id;
    const description = rate.description ?? '';
    this.originalDescription = description === data.description ? '' : description;
  }

  /**
   * Задаёт описание "Rate B" на вкладке INFO профиля "AAT-REAL ECMTCM 1": плашка рейт-тега,
   * наведение на тоггл "Rate B", кнопка с карандашом, поле "Description" и "Save".
   * @param description Нужное описание; пустая строка очищает поле.
   */
  async applyRateDescription(description: string): Promise<void> {
    if (((await this.readCaseRate()).description ?? '') === description) return;
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.click(this.infoRateTag);
    await this.hover(this.infoCaseRateItem.locator('app-radio'));
    await this.click(this.infoCaseRateItem.locator('app-button-icon.rate-item__button'));
    await this.fill(this.rateDescriptionInput, description);
    const path = `${data.api.rates}/${this.caseRateId}`;
    const saved = this.startSlowResponseWait(
      `PUT ${path}`,
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.rateSettingsModal.locator('app-button.save-button'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'описание рейт-тега принято стендом');
    await this.waitFor(this.rateSettingsModal, 'detached');
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  override async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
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
   * Нажимает кнопку шага и дожидается заголовка следующего шага; потерянный клик повторяется.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(title: string): Promise<void> {
    const next = this.activeTitle.filter({ hasText: formatExactText(title) });
    for (let attempt = 1; ; attempt += 1) {
      await this.click(this.getActiveButton('Next'));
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
   * @param profileName Имя профиля с меткой прогона; профиль не создаётся.
   */
  async openDetailsStep(profileName: string = data.profileName): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(data.stepTitles.name);

    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, profileName);
    await this.checkValue(nameInput, profileName);
    await this.openNextWizardStep(data.stepTitles.upload);

    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.openNextWizardStep(data.stepTitles.configuration);

    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openNextWizardStep(data.stepTitles.details);
    await this.waitFor(this.rateDropdownControl);
  }

  /**
   * Выполняет Preconditions: вход техником A, описание "Rate B", скачивание ECM-файла,
   * визард создания ECU-профиля на шаге "5. Add details".
   */
  async prepareRateTagChoiceCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.recordOriginalDescription();
    await this.applyRateDescription(data.description);
    await this.saveEcmFile();
    await this.openDetailsStep();
  }

  /**
   * Закрывает визард крестиком без создания профиля, если визард открыт.
   */
  async closeCreationWizard(): Promise<void> {
    if (!this.sessionReady || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.isVisible())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.creationWizard, 'detached');
  }

  /**
   * Возвращает исходное описание "Rate B", если оно было записано в Preconditions.
   */
  async restoreRateDescription(): Promise<void> {
    if (!this.sessionReady || this.originalDescription === undefined) return;
    await this.applyRateDescription(this.originalDescription);
  }

  /**
   * Выполняет Cleanup: закрывает визард, возвращает описание "Rate B" и удаляет скачанный файл.
   */
  async cleanUpRateTagChoiceCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCreationWizard(),
      () => this.restoreRateDescription(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900417-001: выбранный в "Choose rate tag" рейт-тег "Rate B" отображается в поле
   * вместе со своим описанием.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateTagChoice({
    rateTagChoicePage: page,
    expectedResult,
  }: RateTagChoiceFixtures): Promise<void> {
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));

    // Шаг 1: контрол поля "Choose rate tag".
    await page.click(page.rateDropdownControl);
    await page.checkClass(page.rateItemsContainer, /\bopen\b/);

    // Шаг 2: рейт-тег "Rate B".
    await page.click(page.caseRateItem);
    await page.waitFor(page.caseRateItem, 'hidden');

    // 2.1: в поле выбран "Rate B".
    await page.checkText(
      page.selectedRateName,
      formatExactText(data.caseRate),
      data.expected.selectedTag,
    );

    // 2.2: рядом описание "AA-900417 description".
    await page.checkText(
      page.selectedRateDescription,
      formatExactText(data.description),
      expectedResult,
    );
  }
}

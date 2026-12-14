import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_RATE_TAG_CHOICE as data } from '../testdata/ecuProfileRateTagChoice.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type RateTagChoiceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagChoiceFixtures.w7-1.js').test>[2]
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
 * Поле "Choose rate tag" шага "5. Add details" визарда "Add ECU Profile", окно "RATE SETTINGS"
 * вкладки INFO профиля "AAT-REAL ECMTCM 1" и подготовка кейса AA-900417-001.
 * Тест работает только через UI: профиль-источник ищется прокруткой таблицы папки, его id берётся
 * из атрибута test-id строки, исходное описание "Rate B" — из поля окна "RATE SETTINGS".
 */
export class EcuProfileRateTagChoicePage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  protected sessionReady = false;

  /** Скачанный ECM-файл F1112C67E.bin. */
  protected ecmDownload: Download | undefined;

  /** Id профиля-источника "AAT-REAL ECMTCM 1" из атрибута test-id его строки. */
  private sourceProfileId: number | undefined;

  /** Исходное описание "Rate B" до Preconditions; пустая строка — описания не было. */
  private originalDescription: string | undefined;

  /**
   * Находит строки таблицы папки или списка Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профилей "AAT-REAL ECMTCM 1" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get sourceRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит активную вкладку раздела ECU Profiles.
   * @returns Локатор ссылки активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит строку Cal ID кейса в таблице всех Cal ID вкладки PUBLIC.
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.tableRows.filter({ has: this.addProfileButton });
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
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага "3. Upload binary files".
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
   * Ожидает HTTP-ответ на запрос, который отправит само приложение, подключая слушатель сразу.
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
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает папку Cal ID на PUBLIC с сортировкой по имени по убыванию и догружает порции до строки;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке PUBLIC ${data.calId}: ${row}`);
  }

  /**
   * Находит строку "AAT-REAL ECMTCM 1" в папке Cal ID PUBLIC и читает id из атрибута test-id строки.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    if (this.sourceProfileId !== undefined) return this.sourceProfileId;
    await this.openFolderAtRow(this.sourceRowsByName);
    await this.checkElementCount(this.sourceRowsByName, 1);
    const testId = await this.getAttribute(this.sourceRowsByName, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    this.sourceProfileId = id;
    return id;
  }

  /**
   * Открывает окно "RATE SETTINGS" рейт-тега "Rate B" на вкладке INFO профиля "AAT-REAL ECMTCM 1":
   * плашка рейт-тега, наведение на тоггл "Rate B", кнопка с карандашом.
   */
  async openRateSettings(): Promise<void> {
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.click(this.infoRateTag);
    await this.hover(this.infoCaseRateItem.locator('app-radio'));
    await this.click(this.infoCaseRateItem.locator('app-button-icon.rate-item__button'));
    await this.waitFor(this.rateDescriptionInput);
  }

  /**
   * Читает текущее описание из поля "Description" открытого окна "RATE SETTINGS".
   * @returns Текст поля; пустая строка — описания нет.
   */
  async readRateDescriptionField(): Promise<string> {
    return test.step(`Прочитать значение поля [локатор=${this.rateDescriptionInput}]`, () =>
      this.rateDescriptionInput.inputValue());
  }

  /**
   * Задаёт описание "Rate B" в окне "RATE SETTINGS": открывает окно, при первом вызове запоминает
   * исходное описание с экрана (описание кейса от прерванного прогона считается пустым),
   * заполняет поле "Description" и нажимает "Save", дожидаясь ответа стенда на запрос приложения.
   * @param description Нужное описание; пустая строка очищает поле.
   */
  async applyRateDescription(description: string): Promise<void> {
    await this.openRateSettings();
    if (this.originalDescription === undefined) {
      const current = await this.readRateDescriptionField();
      this.originalDescription = current === data.description ? '' : current;
    }
    await this.fill(this.rateDescriptionInput, description);
    await this.checkValue(this.rateDescriptionInput, description);
    const saved = this.startSlowResponseWait(
      `PUT ${data.api.ratePath}`,
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.ratePath.test(new URL(response.url()).pathname),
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
  async saveEcmFile(): Promise<void> {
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
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loadTimeoutMs });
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
   * Открывает визард "Add ECU Profile" из строки Cal ID таблицы PUBLIC и доводит его до шага
   * "5. Add details": имя с меткой прогона, ECM-файл с ответом "No" и "No configuration".
   * @param profileName Имя профиля с меткой прогона; профиль не создаётся.
   */
  async openDetailsStep(profileName: string = data.profileName): Promise<void> {
    // Шаг 1 визарда игнорирует "Next", пока приложение не дочитало конфигурации карт Cal ID.
    const mapConfigs = this.startSlowResponseWait(
      data.api.mapConfigs,
      (response) => new URL(response.url()).pathname === data.api.mapConfigs,
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.hover(this.calIdRow);
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, formatExactText(data.stepTitles.review));
    const configs = await mapConfigs();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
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
   * Возвращает исходное описание "Rate B", если оно было прочитано в Preconditions.
   */
  async restoreRateDescription(): Promise<void> {
    if (!this.sessionReady || this.page.isClosed() || this.originalDescription === undefined)
      return;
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

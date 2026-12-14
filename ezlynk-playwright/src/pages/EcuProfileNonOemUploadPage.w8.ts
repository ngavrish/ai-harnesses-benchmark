import { expect, test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NON_OEM_UPLOAD as data } from '../testdata/ecuProfileNonOemUpload.w8.js';
import { ECU_PROFILE_PROPRIETARY as files } from '../testdata/ecuProfileProprietary.w6.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type NonOemUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNonOemUploadFixtures.w8.js').test>[2]
>[0];

type FileKind = keyof typeof files.files;

type VehicleField = keyof typeof data.fields;

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(text)}\\s*$`);
}

/**
 * Схлопывает пробельные символы текста до одиночных пробелов.
 * @param text Исходный текст.
 * @returns Текст без лишних пробелов по краям и внутри.
 */
function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Выбирает пункт дропдауна по записанному значению "Applicable Vehicles": самый длинный пункт, текст
 * которого входит в значение столбца; если ни один не входит, а пункт единственный (столбец не
 * показывает трансмиссию), — этот пункт.
 * @param options Тексты пунктов дропдауна.
 * @param applicableVehicles Записанное значение столбца "Applicable Vehicles".
 * @returns Текст пункта или undefined, если выбрать однозначно нельзя.
 */
function findApplicableOption(options: string[], applicableVehicles: string): string | undefined {
  const contained = options
    .filter((option) => option !== '' && applicableVehicles.includes(option))
    .sort((left, right) => right.length - left.length);
  if (contained[0]) return contained[0];
  return options.length === 1 ? options[0] : undefined;
}

/**
 * Пустой ECU Editor → "Open ECU Profile" → "Upload ECU Profile": визард создания профиля с последовательным
 * выбором машины, двумя не-OEM BIN-файлами (drag-n-drop) и "No configuration" (кейс AA-900410-001).
 * Работает только через UI: значения машины читаются со строки Cal ID таблицы PUBLIC, свои строки
 * ищутся прокруткой с догрузкой порций, уборка удаляет только созданный прогоном профиль по id.
 */
export class EcuProfileNonOemUploadPage extends EcuProfileCanCommandBasePage {
  /** Значение столбца "Applicable Vehicles" строки Cal ID кейса на вкладке PUBLIC. */
  private applicableVehicles: string | undefined;

  /** Скачанные ECM- и TCM-файлы профиля "AAT-REAL ECMTCM 1". */
  private readonly sourceFiles = new Map<FileKind, Download>();

  /** Идентификатор профиля, созданного этим прогоном; уборка удаляет только его. */
  private createdProfileId: number | undefined;

  /**
   * Находит строку Cal ID кейса в таблице всех Cal ID вкладки PUBLIC.
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.calid-name', { hasText: formatExactText(data.calId) }),
    });
  }

  /**
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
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
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит элементы хлебных крошек страницы.
   * @returns Локатор элементов хлебных крошек.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор последней крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит блок загрузки файла шага "3. Upload binary files".
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: files.files[kind].uploadBlock,
      }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор переключателя.
   */
  getOemNoRadio(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio').filter({ hasText: files.oemNo });
  }

  /**
   * Находит поле переключателя "Perform file corrections" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор поля чекбокса переключателя.
   */
  getCorrectionsSwitch(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input[type="checkbox"]',
    );
  }

  /**
   * Находит список конфигураций модуля шага "4. Select configuration".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор списка конфигураций.
   */
  getConfigurationList(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: files.files[kind].badge }),
    });
  }

  /**
   * Находит поле вкладки INFO профиля по подписи (двоеточие после подписи необязательно).
   * @param label Подпись поля.
   * @returns Локатор пары подпись–значение.
   */
  getInfoPair(label: string): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', {
        hasText: new RegExp(`^\\s*${formatRegExpText(label)}:?\\s*$`),
      }),
    });
  }

  /**
   * Находит плейсхолдер пустого ECU Editor в текущей вкладке.
   * @returns Локатор текста приглашения.
   */
  get editorInvite(): Locator {
    return this.page.locator('.ecu-editor-container .map-invite-container p.invite');
  }

  /**
   * Находит кнопку "Open ECU Profile" пустого ECU Editor.
   * @returns Локатор кнопки меню.
   */
  get openProfileButton(): Locator {
    return this.page
      .locator('app-ecu-editor-menu app-button-icon')
      .filter({ hasText: data.menu.open });
  }

  /**
   * Находит пункт "Upload ECU Profile" дропдауна "Open ECU Profile".
   * @returns Локатор подписи пункта.
   */
  get uploadProfileOption(): Locator {
    return this.page
      .locator('app-ecu-editor-menu .dropdown-container app-context-menu-item .title')
      .filter({ hasText: formatExactText(data.menu.upload) });
  }

  /**
   * Находит все поля шага "1. Choose applicable vehicles"; ещё не показанных полей нет в DOM.
   * @returns Локатор пар подпись–значение активного шага.
   */
  get vehiclePairs(): Locator {
    return this.activeStep.locator('app-pair');
  }

  /**
   * Находит поле шага 1 по подписи.
   * @param field Поле машины.
   * @returns Локатор пары подпись–значение.
   */
  getVehiclePair(field: VehicleField): Locator {
    return this.vehiclePairs.filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(data.fields[field]) }),
    });
  }

  /**
   * Находит пункт открытого дропдауна поля шага 1 по точному тексту.
   * @param field Поле машины.
   * @param value Текст пункта.
   * @returns Локатор пункта дропдауна.
   */
  getVehicleOption(field: VehicleField, value: string): Locator {
    return this.getVehiclePair(field)
      .locator('app-dropdown-item')
      .filter({ has: this.page.locator('.text-column', { hasText: formatExactText(value) }) });
  }

  /**
   * Находит редактируемые элементы поля шага 1 (дропдауны и поля ввода).
   * @param field Поле машины.
   * @returns Локатор элементов ввода.
   */
  getVehicleControls(field: VehicleField): Locator {
    return this.getVehiclePair(field).locator(
      'app-dropdown, input, select, textarea, [contenteditable="true"]',
    );
  }

  /**
   * Находит ошибку рядом с кнопкой "Next" подвала активного шага.
   * @returns Локатор текста ошибки.
   */
  get footerError(): Locator {
    return this.activeStep.locator('app-modal-footer app-modal-footer-error');
  }

  /**
   * Находит отмеченные варианты поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор отмеченных точек переключателя.
   */
  getCheckedOemDots(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio .dot.checked');
  }

  /**
   * Находит пункт "No configuration" списка конфигураций модуля.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор пункта; выбранный пункт получает класс check.
   */
  getNoConfiguration(kind: FileKind): Locator {
    return this.getConfigurationList(kind).locator('[test-id$="_no-config"]');
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Догружает порции списка прокруткой, как пользователь, пока строка не появится или не выйдет срок:
   * в корне Cal ID накапливаются сотни записей других прогонов, и порция после прокрутки приходит не сразу.
   * @param locator Строка списка или элемент внутри неё.
   */
  async scrollToListRow(locator: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const rendered = rows.first().waitFor({ timeout: data.listTimeoutMs });
    const settled = rendered.catch(() => undefined);
    await test.step(`Дождаться строк списка [тайм-аут=${data.listTimeoutMs}]`, () => settled);
    const deadline = Date.now() + data.listScrollDeadlineMs;
    while (Date.now() < deadline) {
      if ((await locator.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      const lastRow = rows.last();
      await test.step(`Прокрутить список к последней строке [строк=${shown}]`, async () => {
        await lastRow.scrollIntoViewIfNeeded();
        await lastRow.hover();
        await this.page.mouse.wheel(0, data.listWheelPx);
      });
      const grew = expect(rows).not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs });
      await grew.catch(() => undefined);
    }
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
   * Нажимает app-button после задержки, в течение которой клик по только что показанной кнопке теряется.
   * @param locator Кнопка.
   */
  async clickSettledButton(locator: Locator): Promise<void> {
    await this.waitFor(locator);
    const shownAt = await this.page.evaluate(() => performance.now());
    await test.step(`Дождаться задержки кнопки [мс=${files.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: shownAt,
        ms: files.buttonClickDelayMs,
      });
    });
    await this.click(locator);
  }

  /**
   * Нажимает "Next" активного шага визарда.
   */
  async clickNext(): Promise<void> {
    await this.clickSettledButton(this.getActiveButton('Next'));
  }

  /**
   * Открывает дропдаун поля шага 1 и выбирает пункт.
   * @param field Поле машины.
   * @param value Текст пункта.
   */
  async selectVehicleValue(field: VehicleField, value: string): Promise<void> {
    await this.click(this.getVehiclePair(field).locator('app-dropdown-match'));
    await this.click(this.getVehicleOption(field, value).first());
    await this.checkText(
      this.getVehiclePair(field).locator('app-dropdown-match .content'),
      formatExactText(value),
    );
  }

  /**
   * Открывает дропдаун поля шага 1 и выбирает пункт по записанному значению "Applicable Vehicles":
   * пункты читаются с экрана, пока среди них не найдётся подходящий.
   * @param field Поле машины.
   * @returns Текст выбранного пункта.
   */
  async selectApplicableValue(field: VehicleField): Promise<string> {
    const applicableVehicles = this.applicableVehicles;
    if (!applicableVehicles) throw new Error('Не записаны "Applicable Vehicles" Cal ID');
    const pair = this.getVehiclePair(field);
    await this.click(pair.locator('app-dropdown-match'));
    const optionTexts = pair.locator('app-dropdown-item .text-column');
    await this.waitFor(optionTexts.first());
    let picked: string | undefined;
    await test.step(`Прочитать пункты поля и выбрать по "Applicable Vehicles" [поле=${data.fields[field]}]`, () =>
      expect(async () => {
        const options = (await optionTexts.allInnerTexts()).map(normalizeSpaces);
        picked = findApplicableOption(options, applicableVehicles);
        expect(picked, `пункт поля ${data.fields[field]} из [${options.join('; ')}]`).toBeTruthy();
      }).toPass({ timeout: data.listTimeoutMs }));
    const value = picked ?? '';
    await this.click(this.getVehicleOption(field, value).first());
    await this.checkText(pair.locator('app-dropdown-match .content'), formatExactText(value));
    return value;
  }

  /**
   * Перетаскивает скачанный файл в область блока загрузки и дожидается проверки файла стендом.
   * @param kind Тип файла: ECM или TCM.
   */
  async performFileDrop(kind: FileKind): Promise<void> {
    const file = files.files[kind];
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const base64 = (await readFile(await download.path())).toString('base64');
    const validated = this.startSlowResponseWait(
      file.validatePath,
      (response) => new URL(response.url()).pathname === file.validatePath,
      data.fileTransferTimeoutMs,
    );
    const target = this.getUploadBlock(kind).locator('.file-uploader-container');
    await this.waitFor(target);
    await test.step(`Выполнить перетаскивание файла в блок [файл=${file.name}, блок=${kind}]`, async () => {
      const dataTransfer = await this.page.evaluateHandle(
        ({ content, name }) => {
          const bytes = Uint8Array.from(atob(content), (char) => char.charCodeAt(0));
          const transfer = new DataTransfer();
          transfer.items.add(new File([bytes], name, { type: 'application/octet-stream' }));
          return transfer;
        },
        { content: base64, name: file.name },
      );
      for (const type of ['dragenter', 'dragover', 'drop'])
        await target.dispatchEvent(type, { dataTransfer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
    await this.waitFor(this.getOemNoRadio(kind));
  }

  /**
   * Читает непрозрачность иконки галочки пункта "No configuration".
   * @param kind Модуль: ECM или TCM.
   * @returns Значение CSS opacity иконки.
   */
  async readNoConfigurationTick(kind: FileKind): Promise<string> {
    const icon = this.getNoConfiguration(kind).locator('.check-icon');
    return test.step(`Прочитать видимость галочки [локатор=${icon}]`, () =>
      icon.evaluate((element) => getComputedStyle(element).opacity));
  }

  /**
   * Записывает значение столбца "Applicable Vehicles" строки Cal ID кейса на вкладке PUBLIC.
   */
  async readApplicableVehicles(): Promise<void> {
    await this.openRoute(data.routes.publicRoot);
    await this.scrollToListRow(this.calIdRow);
    const cell = this.calIdRow.locator('.applicable-vehicles');
    await this.waitFor(cell.filter({ hasText: /\S/ }));
    this.applicableVehicles =
      await test.step(`Прочитать "Applicable Vehicles" строки Cal ID [CalId=${data.calId}]`, async () =>
        normalizeSpaces(await cell.innerText()));
  }

  /**
   * Скачивает файл блока "<KIND> CALIBRATION FILE" открытой вкладки файлов с паролем {{TEST_PASSWORD}}.
   * @param kind Тип файла: ECM или TCM.
   */
  async saveSourceFile(kind: FileKind): Promise<void> {
    const file = files.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, files.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      files.api.passwordSecret,
      files.fileTransferTimeoutMs,
    );
    this.sourceFiles.set(kind, download);
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${formatRegExpText(file.name)}$`),
      `имя скачанного ${kind}-файла`,
    );
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1":
   * строка профиля ищется в папке Cal ID на PUBLIC прокруткой, id берётся из её test-id.
   */
  async saveCaseFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const row = this.getProfileRow(files.sourceProfileName).first();
    await this.openFolderAtRow('public', row);
    await this.waitFor(row);
    const testId = (await row.getAttribute('test-id')) ?? '';
    const id = Number(/ecu_profile_id_(\d+)/.exec(testId)?.[1]);
    if (!id) throw new Error(`Нет id в строке ${files.sourceProfileName}: test-id="${testId}"`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по его id через вкладку INFO.
   */
  async deleteUploadedProfile(): Promise<void> {
    const id = this.createdProfileId;
    if (id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.createdProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход техником A, скачанные ECM/TCM-файлы "AAT-REAL ECMTCM 1",
   * записанные "Applicable Vehicles" Cal ID и пустой ECU Editor.
   */
  async prepareUploadCase(): Promise<void> {
    await this.logIn();
    await this.saveCaseFiles();
    await this.readApplicableVehicles();
    await this.openRoute(data.routes.editor);
    await test.step(`Дождаться пустого ECU Editor [путь=${data.routes.editor}]`, () =>
      this.editorInvite.waitFor({ timeout: data.listTimeoutMs }));
    await this.waitFor(this.openProfileButton);
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль и скачанные файлы.
   */
  async cleanUpUploadCase(): Promise<void> {
    await cleanUpAll([() => this.deleteUploadedProfile(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900410-001: не-OEM файлы открывают шаг "4. Select configuration", профиль создаётся
   * как DRAFT в корне Cal ID без полей типа конфигурации.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNonOemUpload({
    nonOemUploadPage: page,
    expectedResult,
  }: NonOemUploadFixtures): Promise<void> {
    const { expected } = data;

    // Шаги 1–2: "Open ECU Profile" → "Upload ECU Profile".
    await page.click(page.openProfileButton);
    await page.click(page.uploadProfileOption);
    await page.checkText(page.activeTitle, data.stepTitles.vehicles, expected.vehicles);
    await page.checkVisibility(page.getVehiclePair('make'), expected.vehicles);
    await page.checkElementCount(page.vehiclePairs, 1, expected.vehicles);

    // Шаги 3–4: Make и Year из шагов кейса.
    const fixedChoices: Array<[VehicleField, string, VehicleField, string]> = [
      ['make', data.make, 'year', expected.year],
      ['year', data.year, 'model', expected.model],
    ];
    for (const [field, value, nextField, nextExpected] of fixedChoices) {
      await page.selectVehicleValue(field, value);
      await page.checkVisibility(page.getVehiclePair(nextField), nextExpected);
    }

    // Шаги 5–7: Model, Engine, Transmission по записанному значению "Applicable Vehicles".
    const recordedChoices: Array<[VehicleField, VehicleField, string]> = [
      ['model', 'engine', expected.engine],
      ['engine', 'transmission', expected.transmission],
      ['transmission', 'calId', expected.calId],
    ];
    for (const [field, nextField, nextExpected] of recordedChoices) {
      await page.selectApplicableValue(field);
      await page.checkVisibility(page.getVehiclePair(nextField), nextExpected);
    }
    await page.checkElementCount(page.vehiclePairs, 6, expected.calId);
    await page.checkText(
      page.getVehiclePair('calId').locator('app-pair-content'),
      formatExactText(data.calId),
      expected.calId,
    );
    await page.checkElementCount(page.getVehicleControls('calId'), 0, expected.calId);

    // Шаг 8: Next.
    await page.clickNext();
    await page.checkText(page.activeTitle, data.stepTitles.name, expected.nameStep);

    // Шаги 9–10: имя профиля и Next.
    const nameInput = page.activeStep.locator('input[formcontrolname="name"]');
    await page.fill(nameInput, data.profileName);
    await page.checkValue(nameInput, data.profileName);
    await page.clickNext();
    await page.checkText(page.activeTitle, data.stepTitles.upload, expected.uploadStep);
    await page.checkVisibility(
      [page.getUploadBlock('ecm'), page.getUploadBlock('tcm')],
      expected.uploadStep,
    );

    // Шаг 11: Next без файлов.
    await page.checkElementCount(page.footerError, 0);
    await page.clickNext();
    await page.checkText(page.footerError, data.noBinaryError, expected.noBinary);
    await page.checkText(page.activeTitle, data.stepTitles.upload, expected.noBinary);

    // Шаги 12–13: перетащить ECM- и TCM-файлы.
    const uploaded = { ecm: expected.ecmUploaded, tcm: expected.tcmUploaded };
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.performFileDrop(kind);
      await page.checkElementCount(
        page.getUploadBlock(kind).locator('.oem app-radio'),
        2,
        uploaded[kind],
      );
      await page.checkElementCount(page.getCheckedOemDots(kind), 0, uploaded[kind]);
      await page.checkCheckbox(page.getCorrectionsSwitch(kind), { not: true }, uploaded[kind]);
    }

    // Шаги 14–15: "No" в "Is this file OEM?".
    const answered = { ecm: expected.ecmNo, tcm: expected.tcmNo };
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.click(page.getOemNoRadio(kind).locator('label'));
      await page.checkClass(
        page.getOemNoRadio(kind).locator('.dot'),
        /\bchecked\b/,
        answered[kind],
      );
      await page.checkCheckbox(page.getCorrectionsSwitch(kind), {}, answered[kind]);
    }

    // Шаг 16: Next.
    await page.clickNext();
    await page.checkText(
      page.activeTitle,
      data.stepTitles.configuration,
      expected.configurationStep,
    );
    await page.checkVisibility(
      [page.getConfigurationList('ecm'), page.getConfigurationList('tcm')],
      expected.configurationStep,
    );

    // Шаги 17–18: "No configuration" в обоих списках.
    const ticked = { ecm: expected.ecmNoConfiguration, tcm: expected.tcmNoConfiguration };
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.click(page.getNoConfiguration(kind));
      await page.checkClass(page.getNoConfiguration(kind), /\bcheck\b/, ticked[kind]);
      await page.checkEqual(
        await page.readNoConfigurationTick(kind),
        data.checkIconOpacity,
        `непрозрачность галочки "No configuration" ${kind}`,
        ticked[kind],
      );
    }

    // Шаги 19–20: Next до "5. Add details" и Next.
    await page.clickNext();
    await page.checkText(page.activeTitle, data.stepTitles.details, expected.detailsStep);
    await page.clickNext();
    await page.checkText(page.activeTitle, data.stepTitles.createAs, expected.createAsStep);
    await page.checkClass(
      page.draftProfileRadio.locator('.dot'),
      /\bchecked\b/,
      expected.createAsStep,
    );
    await page.checkClass(
      page.openInEditorBox.locator('.icon'),
      /\bchecked\b/,
      expected.createAsStep,
    );

    // Шаг 21: снять "Open in Editor".
    await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 22: Create.
    // Тело ответа читается сразу: после перехода приложения на INFO оно уже недоступно.
    let createdBody: Promise<{ id?: unknown } | undefined> = Promise.resolve(undefined);
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) => {
        const isCreate =
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === data.api.createProfile;
        if (isCreate) createdBody = response.json().catch(() => undefined);
        return isCreate;
      },
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    const createdId = (await createdBody)?.id;
    if (typeof createdId === 'number') page.createdProfileId = createdId;
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const infoRoute = new RegExp(`${data.routes.draftFolder}/profile/(\\d+)/info`);
    await test.step(`Дождаться вкладки INFO профиля [путь=${infoRoute}]`, async () => {
      await page.page.waitForURL(infoRoute, { timeout: data.listTimeoutMs });
    });
    const id = Number(infoRoute.exec(page.page.url())?.[1]);
    page.createdProfileId = id;

    // 22.1: вкладка INFO созданного профиля в текущей вкладке.
    await page.checkUrl(page.page, infoRoute, {}, expected.infoOpened);
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.profileName),
      expected.infoOpened,
    );
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      expected.infoOpened,
    );

    // 22.2: корневая папка Cal ID на DRAFT.
    const createdRow = page.getProfileRowById(id);
    await page.openFolderAtRow('draft', createdRow);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draftFolder}(\\?|$)`),
      {},
      expected.inDraftRoot,
    );
    await page.checkElementCount(createdRow, 1, expected.inDraftRoot);
    await page.checkText(
      createdRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expected.inDraftRoot,
    );
    await page.checkElementCount(page.breadcrumbItems, 2, expected.inDraftRoot);
    await page.checkText(
      page.breadcrumbItems.first(),
      formatExactText(data.draftRootCrumbs[0] ?? ''),
      expected.inDraftRoot,
    );
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.draftRootCrumbs[1] ?? ''),
      expected.inDraftRoot,
    );

    // 22.3: на INFO нет полей типа конфигурации.
    await page.openRoute(`${data.routes.draftFolder}/profile/${id}/info`);
    await page.checkVisibility(page.getInfoPair(files.info.profileType));
    await page.checkElementCount(
      page.getInfoPair(data.configurationTypes[0] ?? ''),
      0,
      expected.noConfigurationTypes,
    );
    await page.checkElementCount(
      page.getInfoPair(data.configurationTypes[1] ?? ''),
      0,
      expectedResult,
    );
  }
}

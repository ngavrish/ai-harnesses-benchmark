import { test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NON_OEM_UPLOAD as data } from '../testdata/ecuProfileNonOemUpload.js';
import { ECU_PROFILE_PROPRIETARY as files } from '../testdata/ecuProfileProprietary.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileProprietaryPage } from './EcuProfileProprietaryPage.js';

type NonOemUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNonOemUploadFixtures.js').test>[2]
>[0];

type FileKind = keyof typeof files.files;

type VehicleField = keyof typeof data.fields;

type CalIdRecord = {
  calId: string;
  make: { name: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type RootListBody = { records?: Array<{ value: CalIdRecord }> };

type RootProfile = { id: number; name: string };

type ProfileFolder = 'public' | 'draft';

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Пустой ECU Editor → "Open ECU Profile" → "Upload ECU Profile": визард создания профиля с последовательным
 * выбором машины, двумя не-OEM BIN-файлами (drag-n-drop) и "No configuration" (кейс AA-900410-001).
 */
export class EcuProfileNonOemUploadPage extends EcuProfileProprietaryPage {
  /** Запись Cal ID кейса таблицы PUBLIC: из неё берутся значения "Applicable Vehicles". */
  private vehicleRecord: CalIdRecord | undefined;

  /** Вход выполнен: без него уборка профилей на стенде невозможна. */
  private loggedIn = false;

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
   * Читает запись Cal ID кейса таблицы PUBLIC ("Applicable Vehicles").
   */
  async readApplicableVehicles(): Promise<void> {
    const listed = this.startSlowResponseWait(
      data.api.publicRoot,
      (response) => new URL(response.url()).pathname === data.api.publicRoot && response.ok(),
      data.listTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    await listed();
    const path = `${data.api.publicRoot}?${data.api.calIdQuery}`;
    const body = await test.step(`Прочитать строку Cal ID таблицы PUBLIC [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Таблица Cal ID: HTTP ${response.status}`);
        return (await response.json()) as RootListBody;
      }, path));
    this.vehicleRecord = body.records?.find((record) => record.value.calId === data.calId)?.value;
    if (!this.vehicleRecord) throw new Error(`Нет Cal ID ${data.calId} в таблице PUBLIC`);
  }

  /**
   * Читает все профили корневой папки Cal ID через API стенда в сессии техника (таблица грузит по 15 строк).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Идентификаторы и имена профилей корня Cal ID.
   */
  async readRootProfiles(folder: ProfileFolder): Promise<RootProfile[]> {
    const path = `${data.api.profileList}/${folder}/${data.calId}?${data.api.fullListQuery}`;
    return test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        const body = (await response.json()) as { profiles?: RootProfile[] };
        return (body.profiles ?? []).map(({ id, name }) => ({ id, name }));
      }, path));
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveCaseFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const profiles = await this.readRootProfiles('public');
    const source = profiles.find((profile) => profile.name === files.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${files.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Удаляет профили кейса этого прогона из DRAFT и PUBLIC корня Cal ID.
   */
  async deleteUploadedProfiles(): Promise<void> {
    if (!this.loggedIn) return;
    for (const folder of ['draft', 'public'] as const) {
      const profiles = await this.readRootProfiles(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, скачанные ECM/TCM-файлы "AAT-REAL ECMTCM 1",
   * записанные "Applicable Vehicles" Cal ID и пустой ECU Editor.
   */
  async prepareUploadCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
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
    await cleanUpAll([() => this.deleteUploadedProfiles(), () => this.deleteDownloadedFiles()]);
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
    const record = page.vehicleRecord;
    if (!record) throw new Error('Не записаны "Applicable Vehicles" Cal ID');

    // Шаги 1–2: "Open ECU Profile" → "Upload ECU Profile".
    await page.click(page.openProfileButton);
    await page.click(page.uploadProfileOption);
    await page.checkText(page.activeTitle, data.stepTitles.vehicles, expected.vehicles);
    await page.checkVisibility(page.getVehiclePair('make'), expected.vehicles);
    await page.checkElementCount(page.vehiclePairs, 1, expected.vehicles);

    // Шаги 3–7: Make, Year, Model, Engine, Transmission.
    const choices: Array<[VehicleField, string, VehicleField, string]> = [
      ['make', data.make, 'year', expected.year],
      ['year', data.year, 'model', expected.model],
      ['model', record.modelRange.name, 'engine', expected.engine],
      ['engine', record.engine.name, 'transmission', expected.transmission],
      ['transmission', record.transmission.name, 'calId', expected.calId],
    ];
    for (const [field, value, nextField, nextExpected] of choices) {
      await page.selectVehicleValue(field, value);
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
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const infoRoute = new RegExp(`${data.routes.draftFolder}/profile/(\\d+)/info`);
    await test.step(`Дождаться вкладки INFO профиля [путь=${infoRoute}]`, async () => {
      await page.page.waitForURL(infoRoute, { timeout: data.listTimeoutMs });
    });
    const id = Number(infoRoute.exec(page.page.url())?.[1]);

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
    await page.openFolder('draft');
    const draftRoot = await page.readRootProfiles('draft');
    await page.checkContains(
      draftRoot.map((profile) => `${profile.id} ${profile.name}`),
      `${id} ${data.profileName}`,
      'профиль в списке корневой папки DRAFT',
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

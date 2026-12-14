import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_FULL_OEM as fullOem } from '../testdata/ecuProfileFullOem.w6.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS as data } from '../testdata/ecuProfileReplaceCorrections.w6.js';
import { EcuProfileFullOemPage } from './EcuProfileFullOemPage.w6.js';

type ReplaceCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceCorrectionsFixtures.w6.js').test>[2]
>[0];

type ModuleKind = 'ecm' | 'tcm';

type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Читает id профиля из test-id его строки в списке ECU Profiles.
 * @param row Строка профиля.
 * @returns Идентификатор профиля.
 */
async function readProfileRowId(row: Locator): Promise<number> {
  const testId = await test.step(`Прочитать test-id строки [локатор=${row}]`, () =>
    row.getAttribute('test-id'));
  const id = /^ecu_profile_id_(\d+)$/.exec(testId ?? '')?.[1];
  if (!id) throw new Error(`Нет id в строке списка: test-id="${testId}"`);
  return Number(id);
}

/**
 * Визард "Replace profile" → "Create a new profile" с не-OEM ECM и TCM на вкладке INFO public-профиля,
 * вкладка "BINARIES & CONFIGURATIONS" нового профиля и подготовка кейса AA-900526-001.
 * Всё — через UI, как пользователь: строки ищутся прокруткой списка, уборка — по id профилей этого прогона.
 */
export class EcuProfileReplaceCorrectionsPage extends EcuProfileFullOemPage {
  /** Id исходного профиля этого прогона (из ответа на Copy, который отправило приложение). */
  protected sourceId: number | undefined;

  /** Id профиля, созданного заменой в этом прогоне. */
  protected createdId: number | undefined;

  /** Имя профиля замены этого прогона (с шага "Adjust profile info"); задаётся перед "Confirm". */
  protected replacementName: string | undefined;

  /**
   * Возвращает имя исходного профиля кейса с меткой прогона (подклассы задают имя своего кейса).
   * @returns Имя исходного public-профиля.
   */
  get replaceSourceName(): string {
    return data.sourceName;
  }

  /**
   * Находит открытый дропдаун меню профиля с опцией "Replace profile".
   * @returns Локатор дропдауна.
   */
  get replaceMenuDropdown(): Locator {
    return this.page.locator('.dropdown-container').filter({
      has: this.page.locator('app-context-menu-item', {
        hasText: formatExactText(data.options.replace),
      }),
    });
  }

  /**
   * Находит все шаги визардов на странице.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку видимого шага визарда публикации по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит заголовок информационного окна ("Profile is replaced", окно после Copy).
   * @returns Локатор заголовка окна.
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит поле имени копии окна Copy.
   * @returns Локатор поля ввода.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in Editor" окна Copy.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит строку профиля по точному имени, кроме строки исходного профиля этого прогона.
   * @param name Имя профиля.
   * @returns Локатор строки списка.
   */
  getOtherProfileRow(name: string): Locator {
    const own =
      this.sourceId === undefined ? '' : `:not([test-id="ecu_profile_id_${this.sourceId}"])`;
    return this.page.locator(`app-table-body-row${own}`).filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Возвращает имя, под которым скачанный файл загружается в визард.
   * @param kind Модуль: ECM или TCM.
   * @returns Имя загружаемого файла.
   */
  override getUploadFileName(kind: ModuleKind): string {
    return fullOem.files[kind].name;
  }

  /**
   * Ставит ожидание ответа на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      `${method} ${path}`,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.apiTimeoutMs,
    );
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выбирает опцию меню 3dot страницы профиля.
   * @param option Текст опции меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Находит строку профиля прокруткой корня PUBLIC Cal ID (имя по убыванию) и читает её id.
   * @param row Строка профиля.
   * @param name Имя профиля для сообщения об ошибке.
   * @returns Идентификатор профиля.
   */
  async findPublicProfileId(row: Locator, name: string): Promise<number> {
    if (!(await this.openFolderAtRow(row)))
      throw new Error(`Нет профиля ${name} в PUBLIC ${data.calId}`);
    return readProfileRowId(row.first());
  }

  /**
   * Создаёт public-профиль кейса: Copy шаблона (копия попадает в DRAFT) и Publish в корень PUBLIC.
   * Id копии берётся из ответа на Copy, который отправило приложение, и сразу запоминается для уборки.
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @param name Имя нового профиля.
   */
  async createSourceProfile(templateId: number, name: string): Promise<void> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, name);
    if ((await this.openInEditorCheckbox.locator('.icon.checked').count()) > 0)
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.copyProfile} без id профиля`);
    this.sourceId = id;
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.page.locator('app-info-modal .app-modal__content'), 'detached');

    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.options.publish);
    const publishTitle = this.publishStep.locator('app-modal-title .title');
    await this.checkText(publishTitle, data.publishStepTitles.folder);
    await this.click(this.getPublishButton('Next'));
    await this.checkText(publishTitle, data.publishStepTitles.confirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getPublishButton('Publish'));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Находит визард замены ECU-профиля.
   * @returns Локатор компонента визарда.
   */
  override get creationWizard(): Locator {
    return this.page.locator('app-replace-ecu-profile-wizard');
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит имя загруженного файла блока загрузки (полное имя — в атрибуте title).
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор имени файла.
   */
  getUploadedName(kind: ModuleKind): Locator {
    return this.getUploadBlock(kind).locator('app-single-file app-truncate-text-middle');
  }

  /**
   * Находит подпись поля "Is this file OEM?" блока загрузки.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор подписи.
   */
  getOemQuestion(kind: ModuleKind): Locator {
    return this.getUploadBlock(kind).locator('.oem .oem-text');
  }

  /**
   * Находит переключатель "Perform file corrections" блока загрузки.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор компонента переключателя.
   */
  getCorrectionsToggle(kind: ModuleKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"]',
    );
  }

  /**
   * Находит список конфигураций модуля на шаге "Select configuration".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор списка конфигураций.
   */
  getConfigurationList(kind: ModuleKind): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: data.moduleBadges[kind] }),
    });
  }

  /**
   * Находит пункт конфигурации кейса в списке модуля; выбранный пункт получает класс check.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор пункта списка.
   */
  getCaseConfigurationItem(kind: ModuleKind): Locator {
    return this.getConfigurationList(kind)
      .locator('.list-item')
      .filter({
        has: this.page.locator('.list-item__config-name', {
          hasText: formatExactText(data.configurations[kind]),
        }),
      });
  }

  /**
   * Находит чекбокс "Remove old profile after replacement" шага подтверждения.
   * @returns Локатор поля чекбокса.
   */
  get removeOldProfileCheckbox(): Locator {
    return this.activeStep
      .locator('app-check-box')
      .filter({ hasText: data.removeOldProfile })
      .locator('input');
  }

  /**
   * Находит вкладку "BINARIES & CONFIGURATIONS" страницы профиля.
   * @returns Локатор ссылки вкладки.
   */
  get filesTab(): Locator {
    return this.page.locator('a.tab[href*="/profile/"][href$="/files"]');
  }

  /**
   * Находит переключатель "Perform file corrections" блока калибровочного файла вкладки файлов профиля.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор поля переключателя.
   */
  getCalibrationCorrectionsSwitch(kind: ModuleKind): Locator {
    const block = this.page.locator('app-panel.panel-calibration app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.calibrationBlocks[kind] }),
    });
    return block.locator('app-pair.file-corrections__item app-round-switch input');
  }

  /**
   * Читает прозрачность иконки галочки пункта списка конфигураций.
   * @param item Пункт списка.
   * @returns Значение CSS opacity иконки.
   */
  async readCheckIconOpacity(item: Locator): Promise<string> {
    return test.step(`Прочитать прозрачность галочки [локатор=${item}]`, () =>
      item.locator('.check-icon').evaluate((icon) => getComputedStyle(icon).opacity));
  }

  /**
   * Читает значение поля "Profile name" шага "4. Adjust profile info".
   * @returns Имя создаваемого профиля.
   */
  async readProfileNameValue(): Promise<string> {
    const field = this.activeStep.locator('input[formcontrolname="name"]');
    return test.step(`Прочитать значение поля [локатор=${field}]`, () => field.inputValue());
  }

  /**
   * Удаляет профили, созданные этим прогоном (замена и исходный), по id через 3dot → "Delete" на INFO.
   */
  async deleteReplaceCorrectionsProfiles(): Promise<void> {
    await cleanUpAll([
      async () => {
        // Тест упал после "Confirm", не дойдя до строки нового профиля: она ищется прокруткой PUBLIC
        // по имени этого прогона (с меткой прогона), кроме строки исходного профиля.
        const name = this.replacementName;
        if (this.createdId === undefined && name?.startsWith(this.replaceSourceName)) {
          const row = this.getOtherProfileRow(name);
          if (await this.openFolderAtRow(row)) this.createdId = await readProfileRowId(row.first());
        }
        if (this.createdId === undefined) return;
        await this.deleteOwnProfileById(this.createdId);
        this.createdId = undefined;
      },
      async () => {
        if (this.sourceId === undefined) return;
        await this.deleteOwnProfileById(this.sourceId);
        this.sourceId = undefined;
      },
    ]);
  }

  /**
   * Выполняет Preconditions: вход, скачанные ECM- и TCM-файлы "AAT-REAL ECMTCM 1",
   * свежий public-профиль "AA-900526 source" (Copy "AAT-REAL ECMTCM public" → Publish) и его вкладка INFO.
   */
  async prepareReplaceCorrectionsCase(): Promise<void> {
    await this.logIn();
    await this.saveSourceFiles();
    const templateId = await this.findPublicProfileId(
      this.getProfileRow(data.templateProfileName),
      data.templateProfileName,
    );
    await this.createSourceProfile(templateId, data.sourceName);
    await this.checkText(this.activeProfileTab, data.infoTab);
  }

  /**
   * Выполняет Cleanup: удаляет профили прогона и скачанные файлы.
   */
  async cleanUpReplaceCorrectionsCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteReplaceCorrectionsProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Загружает BIN-файл модуля, проверяет имя и поле "Is this file OEM?", выбирает "No"
   * и проверяет автоматически включённый "Perform file corrections".
   * @param kind Модуль: ECM или TCM.
   * @param uploaded Текст пункта "имя файла и поле OEM" (4.1 или 6.1).
   * @param oemNo Текст пункта "No выбран, corrections включён" (5.1 или 7.1).
   */
  async submitNonOemFile(kind: ModuleKind, uploaded: string, oemNo: string): Promise<void> {
    await this.selectBinaryFile(kind);
    await this.checkAttribute(
      this.getUploadedName(kind),
      'title',
      this.getUploadFileName(kind),
      {},
      uploaded,
    );
    await this.checkText(this.getOemQuestion(kind), data.oemQuestion, uploaded);

    await this.click(this.getOemRadio(kind, 'no').locator('label'));
    await this.checkClass(this.getOemRadio(kind, 'no').locator('.dot'), /\bchecked\b/, oemNo);
    await this.checkClass(
      this.getOemRadio(kind, 'yes').locator('.dot'),
      /^(?!.*\bchecked\b)/,
      oemNo,
    );
    await this.checkElementCount(this.getCorrectionsToggle(kind).locator('input'), 1, oemNo);
    await this.checkCheckbox(this.getCorrectionsToggle(kind).locator('input'), {}, oemNo);
  }

  /**
   * Выбирает конфигурацию кейса в списке модуля и проверяет её отметку галочкой.
   * @param kind Модуль: ECM или TCM.
   * @param expectedResult Текст пункта Expected results (10.1 или 11.1).
   */
  async selectCaseConfiguration(kind: ModuleKind, expectedResult: string): Promise<void> {
    const item = this.getCaseConfigurationItem(kind);
    await this.checkElementCount(item, 1);
    await this.click(item);
    await this.checkClass(item, /\bcheck\b/, expectedResult);
    await this.checkElementCount(
      this.getConfigurationList(kind).locator('.list-item.check'),
      1,
      expectedResult,
    );
    const opacity = await this.readCheckIconOpacity(item);
    await this.checkEqual(opacity, '1', 'галочка выбранной конфигурации видна', expectedResult);
  }

  /**
   * Сценарий AA-900526-001: замена public-профиля новым профилем из не-OEM ECM и TCM
   * с включёнными ECM corrections и выключенными TCM corrections.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceKeepsCorrections({
    replaceCorrectionsPage: page,
    expectedResult,
  }: ReplaceCorrectionsFixtures): Promise<void> {
    const { expected, stepTitles } = data;

    // Шаг 1: 3dot; 1.1: дропдаун с "Replace profile".
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replaceMenuDropdown, expected.menu);
    await page.checkVisibility(page.getMenuItem(data.options.replace), expected.menu);

    // Шаг 2: "Replace profile"; 2.1: шаг "1. Choose replacement option".
    await page.click(page.getMenuItem(data.options.replace));
    await page.checkText(page.activeTitle, stepTitles.option, expected.optionStep);

    // Шаг 3: "Next" при выбранном "Create a new profile"; 3.1: шаг "2. Upload binary files".
    await page.checkClass(page.creatingToggleDot, /\bchecked\b/);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.upload, expected.uploadStep);

    // Шаги 4–5: ECM-файл F1112C67E.bin и "No"; 4.1, 5.1.
    await page.submitNonOemFile('ecm', expected.ecmUploaded, expected.ecmNo);

    // Шаги 6–7: TCM-файл "AAT-REAL ECMTCM 1" и "No"; 6.1, 7.1.
    await page.submitNonOemFile('tcm', expected.tcmUploaded, expected.tcmNo);

    // Шаг 8: выключить TCM "Perform file corrections"; 8.1: ECM включён, TCM выключен.
    await page.click(page.getCorrectionsToggle('tcm').locator('.slider'));
    await page.checkCheckbox(
      page.getCorrectionsToggle('ecm').locator('input'),
      {},
      expected.corrections,
    );
    await page.checkCheckbox(
      page.getCorrectionsToggle('tcm').locator('input'),
      { not: true },
      expected.corrections,
    );

    // Шаг 9: "Next"; 9.1: шаг "3. Select configuration".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.configuration, expected.configurationStep);

    // Шаги 10–11: конфигурации кейса; 10.1, 11.1: отмечены галочкой.
    await page.selectCaseConfiguration('ecm', expected.ecmConfiguration);
    await page.selectCaseConfiguration('tcm', expected.tcmConfiguration);

    // Шаг 12: "Next"; 12.1: шаг "4. Adjust profile info".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.adjust, expected.adjustStep);
    const createdName = await page.readProfileNameValue();

    // Шаг 13: "Next"; 13.1: шаг "5. Add release notes".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.releaseNotes, expected.notesStep);

    // Шаг 14: "Next"; 14.1: шаг "6. Confirm replacement" ("Remove old profile" не включается).
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.confirm, expected.confirmStep);
    await page.checkCheckbox(page.removeOldProfileCheckbox, { not: true });

    // Шаг 15: "Confirm"; 15.1: визард закрыт, окно "Profile is replaced".
    page.replacementName = createdName;
    const replaced = page.startApiWait('POST', `/api/ECUProfile/${page.sourceId}/Replacement/New`);
    await page.click(page.getActiveButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, expected.replacedModal);

    // Шаг 16: "OK"; 16.1: окно закрыто.
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 17: вкладка "BINARIES & CONFIGURATIONS" созданного профиля; строка ищется прокруткой PUBLIC.
    const createdId = await page.findPublicProfileId(
      page.getOtherProfileRow(createdName),
      createdName,
    );
    page.createdId = createdId;
    await page.openProfileInfo('public', createdId);
    await page.click(page.filesTab);
    await page.checkText(page.activeProfileTab, data.filesTab);

    // 17.1: ECM corrections включён, TCM corrections выключен.
    const ecmSwitch = page.getCalibrationCorrectionsSwitch('ecm');
    const tcmSwitch = page.getCalibrationCorrectionsSwitch('tcm');
    await page.checkElementCount(ecmSwitch, 1, expected.filesCorrections);
    await page.checkElementCount(tcmSwitch, 1, expected.filesCorrections);
    await page.checkCheckbox(ecmSwitch, {}, expected.filesCorrections);
    await page.checkCheckbox(tcmSwitch, { not: true }, expectedResult);
  }
}

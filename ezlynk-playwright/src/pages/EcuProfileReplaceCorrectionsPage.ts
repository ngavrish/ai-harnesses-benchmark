import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS as data } from '../testdata/ecuProfileReplaceCorrections.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileFullOemPage } from './EcuProfileFullOemPage.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.js';

type ReplaceCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceCorrectionsFixtures.js').test>[2]
>[0];

type ModuleKind = 'ecm' | 'tcm';

type ProfileFolder = 'public' | 'draft';

type FolderListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "Replace profile" → "Create a new profile" с не-OEM ECM и TCM на вкладке INFO public-профиля,
 * вкладка "BINARIES & CONFIGURATIONS" нового профиля и подготовка кейса AA-900526-001.
 */
export class EcuProfileReplaceCorrectionsPage extends EcuProfileFullOemPage {
  /** Copy → Publish исходного профиля, дропдаун 3dot, окно "Profile is replaced" и ожидание API. */
  readonly replacer = new EcuProfileReplacePage(this.page);

  private sourceId: number | undefined;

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
   * Читает полный список корня Cal ID через API стенда в сессии техника (в PUBLIC больше 100 профилей).
   * Ответ 5xx стенда повторяется один раз.
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Тело ответа списка папки.
   */
  override async readFullList(folder: ProfileFolder): Promise<FolderListBody> {
    const path = `${data.api.lists[folder]}?${data.api.fullListQuery}`;
    return test.step(`Прочитать полный список папки [путь=${path}]`, async () => {
      const url = new URL(path, this.page.url()).href;
      let response = await this.page.request.get(url, { timeout: data.listTimeoutMs });
      if (response.status() >= 500)
        response = await this.page.request.get(url, { timeout: data.listTimeoutMs });
      if (!response.ok()) throw new Error(`Список папки: HTTP ${response.status()}`);
      return (await response.json()) as FolderListBody;
    });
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
   * Удаляет исходный и созданный заменой профили этого прогона из PUBLIC и DRAFT корня Cal ID
   * через 3dot → "Delete" на вкладке INFO и "Delete" окна "DELETE 1 ITEM".
   */
  async deleteReplaceCorrectionsProfiles(): Promise<void> {
    if (!this.sessionReady || !isRunName(data.sourceName)) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) =>
          profile.name === data.sourceName || profile.name.startsWith(`${data.sourceName}_`),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Выполняет Preconditions: вход, скачанные ECM- и TCM-файлы "AAT-REAL ECMTCM 1",
   * свежий public-профиль "AA-900526 source" (Copy "AAT-REAL ECMTCM public" → Publish) и его вкладка INFO.
   */
  async prepareReplaceCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveSourceFiles();
    const { profiles = [] } = await this.readFullList('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    this.sourceId = await this.replacer.createPublicProfile(template.id, data.sourceName);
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
    await page.checkVisibility(page.replacer.replaceMenuDropdown, expected.menu);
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
    const replaced = page.replacer.startApiWait(
      'POST',
      `/api/ECUProfile/${page.sourceId}/Replacement/New`,
    );
    await page.click(page.getActiveButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.replacer.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.replacer.wizardSteps, 0, expected.replacedModal);

    // Шаг 16: "OK"; 16.1: окно закрыто.
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.replacer.infoModalTitle, 0, expected.modalClosed);

    // Шаг 17: вкладка "BINARIES & CONFIGURATIONS" созданного профиля.
    const { profiles = [] } = await page.readFullList('public');
    const created = profiles.find((profile) => profile.name === createdName);
    if (!created) throw new Error(`Нет профиля ${createdName} в PUBLIC ${data.calId}`);
    await page.replacer.openProfileInfo('public', created.id);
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

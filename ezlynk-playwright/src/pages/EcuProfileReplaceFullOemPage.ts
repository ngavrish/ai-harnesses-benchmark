import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_FULL_OEM as data } from '../testdata/ecuProfileReplaceFullOem.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileFullOemPage } from './EcuProfileFullOemPage.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.js';

type ReplaceFullOemFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceFullOemFixtures.js').test>[2]
>[0];

type UploadKind = keyof typeof data.uploadNames;

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует метку времени UTC в формате YYYYMMDD_HHMM.
 * @param time Момент времени.
 * @returns Метка времени.
 */
function formatUtcStamp(time: Date): string {
  const iso = time.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}_${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

/**
 * Перечисляет метки времени UTC всех минут интервала (с запасом в начале на границу минуты).
 * @param start Начало интервала.
 * @param end Конец интервала.
 * @returns Метки времени YYYYMMDD_HHMM.
 */
function formatUtcStampRange(start: Date, end: Date): string[] {
  const minuteMs = 60000;
  const first = Math.floor(start.getTime() / minuteMs) - data.nameClockSlackMinutes;
  const last = Math.floor(end.getTime() / minuteMs);
  const stamps: string[] = [];
  for (let minute = first; minute <= last; minute += 1)
    stamps.push(formatUtcStamp(new Date(minute * minuteMs)));
  return stamps;
}

/**
 * Визард "Replace profile" → "Create a new profile" с OEM ECM и OEM TCM на вкладке INFO public-профиля
 * и подготовка кейса AA-900530-001 (свежий исходный профиль, скачанные BIN-файлы Cal ID).
 */
export class EcuProfileReplaceFullOemPage extends EcuProfileFullOemPage {
  /** Copy → Publish исходного профиля и элементы визарда замены. */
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
   * Возвращает имя BIN-файла кейса для загрузки в визард.
   * @param kind Тип файла: ECM или TCM.
   * @returns Имя "AA-900530 ECM OEM.bin" или "AA-900530 TCM OEM.bin".
   */
  override getUploadFileName(kind: UploadKind): string {
    return data.uploadNames[kind];
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит имя загруженного файла в блоке загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор имени файла.
   */
  getUploadedName(kind: UploadKind): Locator {
    return this.getUploadBlock(kind).locator('.name');
  }

  /**
   * Находит подпись поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор подписи.
   */
  getOemQuestion(kind: UploadKind): Locator {
    return this.getUploadBlock(kind).locator('.oem .oem-text');
  }

  /**
   * Находит переключатель "Perform file corrections" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор поля переключателя.
   */
  getCorrectionsSwitch(kind: UploadKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input',
    );
  }

  /**
   * Находит поле активного шага визарда по formcontrolname.
   * @param name Значение formcontrolname.
   * @returns Локатор поля ввода.
   */
  getStepField(name: 'name' | 'description' | 'privateComments'): Locator {
    return this.activeStep.locator(`[formcontrolname="${name}"]`);
  }

  /**
   * Удаляет исходный и созданный заменой профили этого прогона из PUBLIC и DRAFT корня Cal ID.
   */
  async deleteReplaceFullOemProfiles(): Promise<void> {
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
   * Выполняет Preconditions: вход, уборка остатков, скачанные BIN-файлы, свежий public-профиль
   * "AA-900530 source" (Copy шаблона → Publish в корень) и его вкладка INFO.
   */
  async prepareReplaceFullOemCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteReplaceFullOemProfiles();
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
  async cleanUpReplaceFullOemCase(): Promise<void> {
    await cleanUpAll([
      () => this.deleteReplaceFullOemProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Загружает BIN-файл кейса, проверяет блок загрузки и выбирает "Yes" в "Is this file OEM?".
   * @param kind Тип файла: ECM или TCM.
   * @param uploaded Текст пункта "имя файла и поле OEM" (4.1 или 6.1).
   * @param oem Текст пункта "Yes выбран, коррекции выключены" (5.1 или 7.1).
   */
  async submitOemFile(kind: UploadKind, uploaded: string, oem: string): Promise<void> {
    await this.selectBinaryFile(kind);
    await this.checkText(
      this.getUploadedName(kind),
      new RegExp(`^\\s*${formatRegExpText(data.uploadNames[kind])}\\s*$`),
      uploaded,
    );
    await this.checkText(this.getOemQuestion(kind), data.oemQuestion, uploaded);

    await this.click(this.getOemRadio(kind, 'yes').locator('label'));
    await this.checkClass(this.getOemRadio(kind, 'yes').locator('.dot'), /\bchecked\b/, oem);
    await this.checkElementCount(this.getCorrectionsSwitch(kind), 1, oem);
    await this.checkCheckbox(this.getCorrectionsSwitch(kind), { not: true }, oem);
  }

  /**
   * Читает значение поля "Profile name" шага "3. Adjust profile info".
   * @returns Имя создаваемого профиля.
   */
  async readProfileNameValue(): Promise<string> {
    const field = this.getStepField('name');
    return test.step(`Прочитать значение поля [локатор=${field}]`, () => field.inputValue());
  }

  /**
   * Сценарий AA-900530-001: замена public-профиля новым профилем из OEM ECM и OEM TCM.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceWithFullOem({
    replaceFullOemPage: page,
    expectedResult,
  }: ReplaceFullOemFixtures): Promise<void> {
    const { expected, stepTitles } = data;

    // Шаг 1: 3dot; 1.1: дропдаун с "Replace profile".
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replacer.replaceMenuDropdown, expected.menu);
    await page.checkVisibility(page.getMenuItem(data.options.replace), expected.menu);

    // Шаг 2: "Replace profile"; 2.1: шаг "1. Choose replacement option".
    const wizardOpened = new Date();
    await page.click(page.getMenuItem(data.options.replace));
    await page.checkText(page.activeTitle, stepTitles.option, expected.optionStep);

    // Шаг 3: "Next" при выбранном "Create a new profile"; 3.1: шаг "2. Upload binary files".
    await page.checkClass(page.creatingToggleDot, /\bchecked\b/);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.upload, expected.uploadStep);

    // Шаги 4–5: ECM-файл и "Yes"; 4.1, 5.1.
    await page.submitOemFile('ecm', expected.ecmUploaded, expected.ecmOem);

    // Шаги 6–7: TCM-файл и "Yes"; 6.1, 7.1.
    await page.submitOemFile('tcm', expected.tcmUploaded, expected.tcmOem);

    // Шаг 8: "Next"; 8.1: шаг "3. Adjust profile info", видимого "Select configuration" нет.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.adjust, expected.adjustStep);
    await page.checkElementCount(page.visibleConfigurationSteps, 0, expected.adjustStep);
    const adjustOpened = new Date();

    // 8.2: имя исходного профиля + "_" + UTC YYYYMMDD_HHMM времени прохождения визарда.
    const stamps = formatUtcStampRange(wizardOpened, adjustOpened).join('|');
    const namePattern = new RegExp(`^${formatRegExpText(data.sourceName)}_(${stamps})$`);
    await page.checkValue(page.getStepField('name'), namePattern, expected.profileName);
    const createdName = await page.readProfileNameValue();

    // 8.3: плейсхолдеры полей описаний.
    for (const field of ['description', 'privateComments'] as const)
      await page.checkAttribute(
        page.getStepField(field),
        'placeholder',
        data.placeholders[field],
        {},
        expected.placeholders,
      );

    // Шаг 9: "Next"; 9.1: шаг "4. Add release notes".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.releaseNotes, expected.notesStep);

    // Шаг 10: "Next"; 10.1: шаг "5. Confirm replacement".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.confirm, expected.confirmStep);

    // Шаг 11: "Confirm"; 11.1: визард закрыт, окно "Profile is replaced".
    const replaced = page.replacer.startApiWait(
      'POST',
      `/api/ECUProfile/${page.sourceId}/Replacement/New`,
    );
    await page.click(page.getActiveButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.replacer.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.replacer.wizardSteps, 0, expected.replacedModal);

    // Шаг 12: "OK"; 12.1: окно закрыто.
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.replacer.infoModalTitle, 0, expected.modalClosed);

    // Шаг 13: вкладка INFO созданного профиля; 13.1: "Proprietary / OEM" для ECM и TCM.
    const { profiles = [] } = await page.readFullList('public');
    const created = profiles.find((profile) => profile.name === createdName);
    if (!created) throw new Error(`Нет профиля ${createdName} в PUBLIC ${data.calId}`);
    await page.replacer.openProfileInfo('public', created.id);
    await page.checkText(page.activeProfileTab, data.infoTab);
    await page.checkElementCount(page.profileTypeRows, 2, expected.profileType);
    const ecmType = page.getProfileTypeRow('ecm').locator('app-ecu-profile-type');
    await page.checkText(ecmType, data.proprietaryOem, expected.profileType);
    const tcmType = page.getProfileTypeRow('tcm').locator('app-ecu-profile-type');
    await page.checkText(tcmType, data.proprietaryOem, expectedResult);
  }
}

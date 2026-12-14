import { expect, test, type Download, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_REPLACE_RATE_TAG as data } from '../testdata/ecuProfileReplaceRateTag.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplaceAdjustInfoPage } from './EcuProfileReplaceAdjustInfoPage.js';
import { formatExactText } from './EcuProfileReplacePage.js';

type ReplaceRateTagFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceRateTagFixtures.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

/** Рейт-тег и его описание в поле "Rate" вкладки INFO. */
type ShownRate = { tag: string; description: string };

/**
 * Визард "Replace profile" → "Create a new profile" кейса AA-900537-001 и поле "Rate" вкладки INFO;
 * подготовка (скачанные ECM/TCM, своя public-копия "AAT-REAL ECMTCM public") и уборка.
 */
export class EcuProfileReplaceRateTagPage extends EcuProfileReplaceAdjustInfoPage {
  private rateSourceId = 0;

  private sourceRate: ShownRate = { tag: '', description: '' };

  private lastNextAt: number | undefined;

  /** Нажат "Confirm" замены: Cleanup дожидается появления нового профиля. */
  private replacementConfirmed = false;

  private readonly binaryFiles = new Map<FileKind, Download>();

  /**
   * Находит поле "Rate" вкладки INFO.
   * @returns Локатор пары "подпись — содержимое" поля.
   */
  get rateField(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatExactText(data.rateKey) }),
      })
      .first();
  }

  /**
   * Находит название текущего рейт-тега поля "Rate".
   * @returns Локатор названия рейт-тега.
   */
  get currentRateTag(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит описание текущего рейт-тега поля "Rate".
   * @returns Локатор текста описания.
   */
  get currentRateDescription(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-description .truncated-text-inner',
    );
  }

  /**
   * Находит блок загрузки файла шага "2. Upload binary files".
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: FileKind): Locator {
    return this.wizardStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: data.files[kind].uploadBlock,
      }),
    });
  }

  /**
   * Находит точку варианта "No" поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор точки переключателя.
   */
  getOemNoDot(kind: FileKind): Locator {
    return this.getUploadBlock(kind)
      .locator('.oem app-radio')
      .filter({ hasText: data.oemNo })
      .locator('.dot');
  }

  /**
   * Дожидается появления элемента, который стенд отрисовывает после медленного ответа API.
   * @param locator Локатор элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться элемента [локатор=${locator}, мс=${data.fileTransferTimeoutMs}]`, () =>
      locator.waitFor({ timeout: data.fileTransferTimeoutMs }));
  }

  /**
   * Нажимает "Next" визарда, выдерживая задержку кнопки после предыдущего нажатия.
   */
  async submitWizardNext(): Promise<void> {
    if (this.lastNextAt !== undefined) await this.waitForButtonDelay(this.lastNextAt);
    await this.click(this.getWizardButton('Next'));
    this.lastNextAt = await this.readPageTime();
  }

  /**
   * Скачивает файл блока "<KIND> CALIBRATION FILE" открытой вкладки файлов с паролем {{TEST_PASSWORD}}.
   * @param kind Тип файла: ECM или TCM.
   */
  async saveBinaryFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    await this.waitForSlowElement(block.locator('.download-link'));
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    this.binaryFiles.set(kind, download);
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${file.name.replace(/\./g, '\\.')}$`),
      `имя скачанного ${kind}-файла`,
    );
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveBinaryFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const source = (await this.readFolderProfiles('public')).find(
      (item) => item.name === data.binarySourceProfileName,
    );
    if (!source) throw new Error(`Нет профиля ${data.binarySourceProfileName} в PUBLIC`);
    await this.openRoute(data.routes.buildFiles(source.id));
    await this.saveBinaryFile('ecm');
    await this.saveBinaryFile('tcm');
  }

  /**
   * Загружает скачанный файл в блок шага "2. Upload binary files" и выбирает "No" в "Is this file OEM?".
   * @param kind Тип файла: ECM или TCM.
   */
  async selectBinaryFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const download = this.binaryFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await download.path());
    const validated = this.startSlowResponseWait(
      file.validatePath,
      (response) => new URL(response.url()).pathname === file.validatePath,
      data.fileTransferTimeoutMs,
    );
    await test.step(`Выбрать файл в блоке загрузки [файл=${file.name}]`, () =>
      this.getUploadBlock(kind)
        .locator('input[type="file"]')
        .setInputFiles({ name: file.name, mimeType: 'application/octet-stream', buffer }));
    await this.checkEqual((await validated()).ok(), true, `проверка ${kind}-файла принята стендом`);
    await this.click(this.getOemNoDot(kind));
    await this.checkClass(this.getOemNoDot(kind), data.checkedClass);
  }

  /**
   * Читает рейт-тег и описание поля "Rate" открытой вкладки INFO.
   * @returns Отображаемые рейт-тег и описание.
   */
  async readShownRate(): Promise<ShownRate> {
    await this.waitForSlowElement(this.currentRateTag);
    return test.step(`Прочитать поле Rate [адрес=${this.page.url()}]`, async () => ({
      tag: (await this.currentRateTag.innerText()).trim(),
      description: (await this.currentRateDescription.innerText()).trim(),
    }));
  }

  /**
   * Открывает визард замены своего исходного профиля и доходит до шага "6. Confirm replacement":
   * "Create a new profile" → ECM и TCM с "No" в "Is this file OEM?" → конфигурации по умолчанию →
   * "Adjust profile info" → "Add release notes"; "Remove old profile after replacement" выключен.
   */
  async openReplaceWizardAtConfirm(): Promise<void> {
    await this.openProfileInfo('public', this.rateSourceId);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, data.checkedClass);
    await this.submitWizardNext();
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
    await this.submitWizardNext();
    await this.checkText(this.wizardTitle, data.stepTitles.configuration);
    await this.submitWizardNext();
    await this.checkText(this.wizardTitle, data.stepTitles.adjust);
    await this.fill(this.profileNameInput, data.newName);
    await this.checkValue(this.profileNameInput, data.newName);
    await this.submitWizardNext();
    await this.checkText(this.wizardTitle, data.stepTitles.releaseNotes);
    await this.submitWizardNext();
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
    await this.checkText(this.getConfirmName(data.confirmWith), formatExactText(data.newName));
    await this.checkElementCount(this.confirmCheckboxes, 2);
    await this.checkCheckbox(this.confirmCheckboxes.first(), { not: true });
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков прогона, скачивание ECM/TCM, своя public-копия
   * "AAT-REAL ECMTCM public" с рейт-тегом исходного, визард замены на шаге "6. Confirm replacement".
   */
  async prepareRateTagCase(): Promise<void> {
    await this.logIn();
    await this.deleteRateTagProfiles();
    await this.saveBinaryFiles();
    const template = (await this.readFolderProfiles('public')).find(
      (item) => item.name === data.templateProfileName,
    );
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.rateSourceId = await this.createPublicProfile(template.id, data.sourceName);
    this.sourceRate = await this.readShownRate();
    await this.openReplaceWizardAtConfirm();
  }

  /**
   * Проверяет, что имя — исходный профиль прогона или созданный из него профиль замены.
   * @param name Имя профиля.
   * @returns true для профилей кейса этого прогона.
   */
  isCaseProfileName(name: string): boolean {
    return isRunName(name) && (name === data.sourceName || name === data.newName);
  }

  /**
   * Находит id нового профиля замены в корне PUBLIC по имени, заданному на шаге "4. Adjust profile info".
   * @returns Идентификатор нового профиля.
   */
  async findReplacementId(): Promise<number> {
    // Новый профиль может попасть в список PUBLIC не сразу после ответа на замену.
    let id = 0;
    await expect(async () => {
      const created = (await this.readFolderProfiles('public')).filter(
        (item) => item.name === data.newName,
      );
      const [match] = created;
      if (!match || created.length !== 1)
        throw new Error(`Профилей "${data.newName}" в PUBLIC: ${created.length}`);
      id = match.id;
    }).toPass({ timeout: data.fileTransferTimeoutMs });
    return id;
  }

  /**
   * Удаляет профили кейса этого прогона (исходную копию и профиль замены) из PUBLIC и DRAFT.
   */
  async deleteRateTagProfiles(): Promise<void> {
    // Профиль замены может появиться в списке с задержкой: дожидаемся его, но удаляем остальное в любом случае.
    let waitError: unknown;
    if (this.replacementConfirmed)
      await this.findReplacementId().catch((error) => (waitError = error));
    this.replacementConfirmed = false;
    for (const folder of ['public', 'draft'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter((item) =>
        this.isCaseProfileName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
    if (waitError) throw waitError;
  }

  /**
   * Сценарий AA-900537-001: замена новым профилем и рейт-тег с описанием на INFO нового профиля.
   * @param fixtures Визард на шаге "6. Confirm replacement" и текст ожидаемого результата.
   */
  static async checkRateInherited({
    replaceRateTagPage: page,
    expectedResult,
  }: ReplaceRateTagFixtures): Promise<void> {
    // Шаг 1: "Confirm".
    const replaced = page.startApiWait('POST', data.api.buildReplaceNewPath(page.rateSourceId));
    await page.click(page.getWizardButton('Confirm'));
    page.replacementConfirmed = true;
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, data.expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, data.expected.replacedModal);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, data.expected.modalClosed);

    // Шаг 3: вкладка INFO нового профиля.
    await page.openProfileInfo('public', await page.findReplacementId());
    await page.checkText(page.activeProfileTab, data.infoTab);
    await page.checkText(
      page.currentRateTag,
      formatExactText(page.sourceRate.tag),
      data.expected.rateInherited,
    );
    await page.checkText(
      page.currentRateTag,
      formatExactText(data.rateTag),
      data.expected.rateInherited,
    );
    await page.checkText(
      page.currentRateDescription,
      formatExactText(page.sourceRate.description),
      data.expected.rateInherited,
    );
    await page.checkText(
      page.currentRateDescription,
      formatExactText(data.rateDescription),
      expectedResult,
    );
  }
}

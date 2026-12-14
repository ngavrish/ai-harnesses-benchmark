import { test, type Download, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_FULL_OEM as data } from '../testdata/ecuProfileFullOem.w6.js';
import { EcuProfilePublicInSubfolderPage } from './EcuProfilePublicInSubfolderPage.w6.js';

type FullOemFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFullOemFixtures.w6.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

type OemAnswer = 'no' | 'yes';

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение подписи поля INFO с необязательным двоеточием.
 * @param label Подпись поля.
 * @returns Регулярное выражение подписи.
 */
function formatPairKey(label: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(label)}:?\\s*$`);
}

/**
 * Читает id профиля из test-id его строки в списке ECU Profiles.
 * @param row Строка профиля.
 * @returns Идентификатор профиля.
 */
async function readProfileRowId(row: Locator): Promise<number> {
  const testId = (await row.getAttribute('test-id')) ?? '';
  const id = /^ecu_profile_id_(\d+)$/.exec(testId)?.[1];
  if (!id) throw new Error(`Нет id в строке списка: test-id="${testId}"`);
  return Number(id);
}

/**
 * Визард создания ECU-профиля с OEM ECM и OEM TCM, вкладка INFO созданного профиля и подготовка
 * кейса AA-900448-001 (скачанные файлы, визард на шаге загрузки). Всё — через UI, как пользователь.
 */
export class EcuProfileFullOemPage extends EcuProfilePublicInSubfolderPage {
  private readonly sourceFiles = new Map<FileKind, Download>();

  /** Id профиля, созданного этим прогоном (из ответа на "Create", который отправило приложение). */
  private fullOemProfileId: number | undefined;

  /**
   * Возвращает имя создаваемого OEM-профиля.
   * @returns Имя профиля "AA-900448 profile <BENCH_VARIANT>".
   */
  get oemProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит блок загрузки файла шага "3. Upload binary files".
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: data.files[kind].uploadBlock,
      }),
    });
  }

  /**
   * Находит вариант поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @param answer Вариант: "No" или "Yes".
   * @returns Локатор переключателя.
   */
  getOemRadio(kind: FileKind, answer: OemAnswer): Locator {
    const text = answer === 'no' ? data.oemNo : data.oemYes;
    return this.getUploadBlock(kind).locator('.oem app-radio').filter({ hasText: text });
  }

  /**
   * Находит шаги визарда с заголовком "Select configuration" среди всех шагов, включая скрытые.
   * @returns Локатор шагов выбора конфигурации.
   */
  get configurationSteps(): Locator {
    return this.page.locator('app-modal-wizard-step').filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.stepTitles.configuration }),
    });
  }

  /**
   * Находит видимые пользователю шаги визарда с заголовком "Select configuration".
   * @returns Локатор видимых шагов выбора конфигурации.
   */
  get visibleConfigurationSteps(): Locator {
    return this.configurationSteps.filter({ visible: true });
  }

  /**
   * Находит поле вкладки INFO профиля по подписи.
   * @param label Подпись поля.
   * @returns Локатор пары подпись–значение.
   */
  getInfoPair(label: string): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatPairKey(label) }),
    });
  }

  /**
   * Находит строки поля "Profile type" вкладки INFO.
   * @returns Локатор строк типа профиля.
   */
  get profileTypeRows(): Locator {
    return this.getInfoPair(data.info.profileType).locator('.type-row');
  }

  /**
   * Находит строку поля "Profile type" с плашкой модуля.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор строки типа профиля.
   */
  getProfileTypeRow(kind: FileKind): Locator {
    return this.profileTypeRows.filter({
      has: this.page.locator('app-badge', { hasText: data.files[kind].badge }),
    });
  }

  /**
   * Нажимает "Confirm" окна скачивания и дожидается проверки пароля и начала скачивания:
   * проверка пароля на стенде бывает дольше 15 с, поэтому ответ ждётся с увеличенным тайм-аутом.
   * @param secretPath Путь API проверки пароля.
   * @param downloadTimeoutMs Сколько ждать проверки пароля и начала скачивания.
   * @returns Скачивание, начатое после подтверждения.
   */
  override async confirmDownload(
    secretPath: string,
    downloadTimeoutMs: number = data.fileTransferTimeoutMs,
  ): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: downloadTimeoutMs });
    pendingDownload.catch(() => undefined);
    const confirmed = this.startSlowResponseWait(
      secretPath,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === secretPath &&
        response.ok(),
      downloadTimeoutMs,
    );
    await this.click(this.modalConfirmButton);
    await confirmed();
    const download = await test.step(`Дождаться скачивания файла [путь=${secretPath}]`, () =>
      pendingDownload);
    this.downloads.push(download);
    return download;
  }

  /**
   * Скачивает файл блока "<KIND> CALIBRATION FILE" открытой вкладки файлов с паролем {{TEST_PASSWORD}}.
   * @param kind Тип файла: ECM или TCM.
   */
  async saveSourceFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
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
   * строка профиля ищется прокруткой корня PUBLIC Cal ID, id берётся из её test-id.
   */
  async saveSourceFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const row = this.getProfileRow(data.sourceProfileName).first();
    if (!(await this.openFolderAtRow(row)))
      throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    const sourceId = await readProfileRowId(row);
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Возвращает имя, под которым скачанный файл загружается в визард (подклассы задают имя своего кейса).
   * @param kind Тип файла: ECM или TCM.
   * @returns Имя загружаемого файла.
   */
  getUploadFileName(kind: FileKind): string {
    return data.files[kind].name;
  }

  /**
   * Выбирает скачанный файл в блоке загрузки и дожидается проверки файла стендом и вопроса "Is this file OEM?".
   * @param kind Тип файла: ECM или TCM.
   */
  async selectBinaryFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const uploadName = this.getUploadFileName(kind);
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await download.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startSlowResponseWait(
      file.validatePath,
      (response) => new URL(response.url()).pathname === file.validatePath,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getUploadBlock(kind).locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${uploadName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: uploadName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
    await this.waitFor(this.getOemRadio(kind, 'no'));
    await this.waitFor(this.getOemRadio(kind, 'yes'));
  }

  /**
   * Открывает визард создания ECU-профиля в папке Cal ID кейса: "+ New" → "Create ECU Profile".
   */
  async openCreationWizard(): Promise<void> {
    await this.openList();
    await this.click(this.newButton);
    await this.trackMapConfigs();
    await this.click(this.getNewOption(data.createProfileOption));
    await this.waitFor(this.activeTitle);
  }

  /**
   * Открывает визард, вводит имя профиля на шаге 2 и загружает ECM- и TCM-файлы на шаге 3.
   */
  async openWizardOnUploadStep(): Promise<void> {
    await this.openCreationWizard();
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, this.oemProfileName);
    await this.checkValue(nameInput, this.oemProfileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
  }

  /**
   * Закрывает дропдаун меню 3dot вкладки INFO повторным нажатием на 3dot, если меню открыто.
   */
  async closeProfileMenu(): Promise<void> {
    const option = this.getMenuItem(data.options.delete);
    if (!(await option.isVisible())) return;
    await this.click(this.profileMenuButton);
    await this.waitFor(option, 'hidden');
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по id через 3dot → "Delete" → "Delete" на вкладке INFO.
   */
  async deleteFullOemProfile(): Promise<void> {
    if (this.fullOemProfileId === undefined) return;
    await this.deleteOwnProfileById(this.fullOemProfileId);
    this.fullOemProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход, скачанные файлы,
   * визард создания профиля на шаге "3. Upload binary files" с обоими файлами.
   */
  async prepareFullOemCase(): Promise<void> {
    await this.logIn();
    await this.saveSourceFiles();
    await this.openWizardOnUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает меню 3dot, удаляет созданный профиль и скачанные файлы.
   */
  async cleanUpFullOemCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeProfileMenu(),
      () => this.deleteFullOemProfile(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900448-001: профиль с OEM ECM и OEM TCM создаётся без шага выбора конфигурации,
   * показывает две строки "Proprietary / OEM", не имеет полей типа конфигурации и "Open in Editor" в меню INFO.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFullOemProfile({
    fullOemPage: page,
    expectedResult,
  }: FullOemFixtures): Promise<void> {
    const { expected, info } = data;

    // Шаг 1: "Yes" для ECM.
    await page.click(page.getOemRadio('ecm', 'yes').locator('label'));
    await page.checkClass(page.getOemRadio('ecm', 'yes').locator('.dot'), /\bchecked\b/);

    // Шаг 2: "Yes" для TCM.
    await page.click(page.getOemRadio('tcm', 'yes').locator('label'));
    await page.checkClass(page.getOemRadio('tcm', 'yes').locator('.dot'), /\bchecked\b/);

    // Шаг 3: Next; 3.1: шаг "4. Add details", видимого шага "Select configuration" нет.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, data.stepTitles.details, expected.detailsStep);
    await page.checkElementCount(page.visibleConfigurationSteps, 0, expected.detailsStep);

    // Шаг 4: Create; id профиля — из ответа на запрос, который отправило приложение.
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
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    page.fullOemProfileId = id;
    await page.checkUrl(page.page, new RegExp(`${data.routes.publicFolder}/profile/${id}/info`));

    // 4.1: две строки "Proprietary / OEM" с плашками ECM и TCM.
    await page.checkElementCount(page.profileTypeRows, 2, expected.profileType);
    for (const kind of ['ecm', 'tcm'] as const) {
      const row = page.getProfileTypeRow(kind);
      await page.checkElementCount(row, 1, expected.profileType);
      await page.checkText(
        row.locator('app-ecu-profile-type'),
        info.proprietaryOem,
        expected.profileType,
      );
    }

    // 4.2: INFO отрисована (есть "Profile type"), полей типов конфигурации нет.
    await page.checkVisibility(page.getInfoPair(info.profileType), expected.configurationType);
    for (const label of [info.ecmConfigurationType, info.tcmConfigurationType])
      await page.checkElementCount(page.getInfoPair(label), 0, expected.configurationType);

    // Шаг 5: 3dot на вкладке INFO; 5.1: меню открыто ("Delete"), "Open in Editor" нет.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getMenuItem(data.options.delete), expectedResult);
    await page.checkElementCount(page.getMenuItem(data.options.openInEditor), 0, expectedResult);
  }
}

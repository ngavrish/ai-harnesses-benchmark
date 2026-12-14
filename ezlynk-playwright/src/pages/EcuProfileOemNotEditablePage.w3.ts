import { test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_OEM_NOT_EDITABLE as data } from '../testdata/ecuProfileOemNotEditable.w3.js';
import { EcuProfileModuleBadgesPage } from './EcuProfileModuleBadgesPage.w3.js';

type OemNotEditableFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemNotEditableFixtures.w3.js').test>[2]
>[0];

const TCM_FILE_NAME = 'F1112C67T.bin';

/** Плашка "NOT EDITABLE" строки OEM-профиля папки Cal ID PUBLIC и подготовка кейса AA-900277-001. */
export class EcuProfileOemNotEditablePage extends EcuProfileModuleBadgesPage {
  protected oemProfileId: number | undefined;

  /**
   * Возвращает имя создаваемого OEM-профиля; наследники других кейсов задают своё имя.
   * @returns Имя OEM-профиля с меткой варианта и номером повтора.
   */
  protected get oemProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока ECM.
   * @returns Локатор переключателя.
   */
  get ecmOemYesRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока TCM.
   * @returns Локатор переключателя.
   */
  get tcmOemYesRadio(): Locator {
    return this.tcmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Находит строку созданного OEM-профиля.
   * @returns Локатор строки таблицы.
   */
  get oemProfileRow(): Locator {
    if (this.oemProfileId === undefined)
      throw new Error(`Профиль ${this.oemProfileName} не создан`);
    return this.getProfileRowById(this.oemProfileId);
  }

  /**
   * Находит плашки строки профиля с заданным текстом.
   * @param row Строка профиля.
   * @param badge Плашка из данных кейса: NOT EDITABLE, ECM или TCM.
   * @returns Локатор плашек с текстом.
   */
  getOemBadges(row: Locator, badge: keyof typeof data.badges): Locator {
    return this.getAllBadges(row).filter({ hasText: data.badges[badge] });
  }

  /**
   * Выбирает скачанный TCM-файл в блоке загрузки и дожидается проверки файла стендом.
   */
  async selectOemTcmFile(): Promise<void> {
    if (!this.tcmDownload) throw new Error(`Файл ${TCM_FILE_NAME} не скачан`);
    const buffer = await readFile(await this.tcmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    const validated = this.startSlowResponseWait(
      data.api.validateTcm,
      (response) => new URL(response.url()).pathname === data.api.validateTcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.tcmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${TCM_FILE_NAME}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: TCM_FILE_NAME, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка TCM-файла принята стендом');
    await this.waitFor(this.tcmOemYesRadio);
  }

  /**
   * Создаёт OEM-профиль с ECM- и TCM-файлами через "Add ECU Profile" строки Cal ID таблицы PUBLIC
   * и запоминает его id. При двух OEM-файлах шага "Create as" нет: "Create" на "4. Add details".
   */
  async createOemProfile(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), this.oemProfileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.selectOemTcmFile();
    await this.click(this.tcmOemYesRadio.locator('label'));
    await this.checkClass(this.tcmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id: number; isDraft?: boolean };
    this.oemProfileId = body.id;
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.publicFolder}/profile/${this.oemProfileId}/info`),
    );
    // INFO созданного профиля: оба модуля ECM и TCM сохранены как OEM.
    await this.checkElementCount(this.infoOemTypeRows, 2);
    await this.waitFor(this.getInfoModuleBadge('ecm').first());
    await this.waitFor(this.getInfoModuleBadge('tcm').first());
  }

  /**
   * Находит строки типа модуля "Proprietary / OEM" на вкладке INFO профиля.
   * @returns Локатор строк типа модуля.
   */
  get infoOemTypeRows(): Locator {
    return this.page.locator('.type-row').filter({ hasText: data.oemTypeRow });
  }

  /**
   * Находит плашку модуля на вкладке INFO профиля.
   * @param module Модуль плашки: ECM или TCM.
   * @returns Локатор плашек модуля.
   */
  getInfoModuleBadge(module: 'ecm' | 'tcm'): Locator {
    return this.page.locator('app-badge').filter({ hasText: data.badges[module] });
  }

  /**
   * Удаляет OEM-профиль, созданный тестом, по его id с вкладки INFO.
   */
  async deleteOemProfiles(): Promise<void> {
    if (this.oemProfileId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.oemProfileId);
    this.oemProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, ECM- и TCM-файлы, OEM-профиль, папка Cal ID PUBLIC.
   */
  async prepareOemNotEditableCase(): Promise<void> {
    await this.logIn();
    await this.deleteOemProfiles();
    await this.saveEcmFile();
    await this.saveTcmFile();
    await this.createOemProfile();
    await this.openRoute(data.routes.publicFolder);
    await this.scrollToListRow(this.oemProfileRow.locator('.profile-name-link'));
    await this.waitFor(this.oemProfileRow);
  }

  /**
   * Сценарий AA-900277-001: у OEM-профиля плашка "NOT EDITABLE" вместо плашек "ECM" и "TCM".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOemNotEditableBadge({
    oemNotEditablePage: page,
    expectedResult,
  }: OemNotEditableFixtures): Promise<void> {
    // Шаг 1: OEM-профиль "AA-900277 OEM" в таблице.
    const row = page.oemProfileRow;
    await page.checkElementCount(row, 1, data.expected.notEditable);
    await page.checkText(
      row.locator('.profile-name-link'),
      data.profileName,
      data.expected.notEditable,
    );
    await page.checkElementCount(
      page.getOemBadges(row, 'notEditable'),
      1,
      data.expected.notEditable,
    );

    // Проверка 1.2: плашек модулей нет.
    await page.checkElementCount(page.getOemBadges(row, 'ecm'), 0, data.expected.noModules);
    await page.checkElementCount(page.getOemBadges(row, 'tcm'), 0, data.expected.noModules);
    // Кроме "NOT EDITABLE" в строке нет плашек с иным текстом модуля.
    await page.checkElementCount(page.getAllBadges(row), 1, expectedResult);
  }
}

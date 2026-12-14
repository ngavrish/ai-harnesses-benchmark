import { readFile } from 'node:fs/promises';
import { test, type Locator } from '@playwright/test';
import { DTC_DEFINITIONS_UPLOAD as data } from '../testdata/dtcDefinitionsUpload.js';
import { createRunName } from '../testdata/runData.js';
import { DtcDefinitionsDownloadPage } from './DtcDefinitionsDownloadPage.js';

type DtcDefinitionsUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/dtcDefinitionsUploadFixtures.js').test>[2]
>[0];

/** Файл "DTC Definitions": имя, под которым он загружается, версия и содержимое. */
export type DtcFile = { name: string; version: number; content: Buffer };

/**
 * Страница "DTC Definitions" для кейса загрузки нового файла: сохранение исходного файла, загрузка
 * нового файла кнопкой "Submit" и возврат исходного файла.
 */
export class DtcDefinitionsUploadPage extends DtcDefinitionsDownloadPage {
  /** Исходный файл стенда (имя, версия и содержимое). */
  originalFile?: DtcFile;

  /** Новый файл "AA-901235 DTC" с меткой прогона и версией больше текущей. */
  newFile?: DtcFile;

  /** Признак того, что на стенде мог быть загружен файл теста и исходный нужно вернуть. */
  private replaced = false;

  /**
   * Находит поле "Drag and drop configuration file here or select a file".
   * @returns Локатор блока загрузки файла.
   */
  get fileUploader(): Locator {
    return this.page.locator('app-dtc-definitions app-file-uploader');
  }

  /**
   * Находит поле выбора файла.
   * @returns Локатор input[type=file] страницы.
   */
  get fileInput(): Locator {
    return this.page.locator('app-dtc-definitions input[type=file]');
  }

  /**
   * Находит кнопку "Submit".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('app-dtc-definitions app-button')
      .filter({ hasText: data.submitButtonText });
  }

  /**
   * Строит файл "DTC Definitions" из содержимого исходного файла с другим значением версии.
   * @param name Имя загружаемого файла.
   * @param version Версия, записываемая в элемент version.
   * @param content Содержимое исходного файла.
   * @returns Файл с заменённой версией.
   */
  static buildDtcFile(name: string, version: number, content: Buffer): DtcFile {
    const text = content.toString('latin1');
    if (!data.versionElement.test(text)) throw new Error('В файле DTC Definitions нет version');
    const replaced = text.replace(data.versionElement, `<version>${version}</version>`);
    return { name, version, content: Buffer.from(replaced, 'latin1') };
  }

  /**
   * Читает версию текущего файла из подписи "File version" на странице.
   * @returns Номер версии.
   */
  async readCurrentVersion(): Promise<number> {
    const text =
      await test.step(`Прочитать версию текущего файла [подпись=${data.fileVersionLabel}]`, async () =>
        (await this.fileVersionInfo.textContent()) ?? '');
    const version = Number(text.replace(data.fileVersionLabel, '').trim());
    if (!Number.isInteger(version)) throw new Error(`Версия файла не прочитана: "${text}"`);
    return version;
  }

  /**
   * Выполняет Preconditions: вход администратора, открытие "DTC Definitions", проверка поля загрузки
   * и кнопки "Submit", скачивание исходного файла и подготовка нового файла "AA-901235 DTC" с версией
   * больше текущей (стенд принимает только версию больше текущей).
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareUploadCase(originalPath: string): Promise<void> {
    await this.prepareCase();
    await this.checkTextContains(this.fileUploader, data.uploadPlaceholder);
    await this.checkVisibility(this.submitButton);
    const version = await this.readCurrentVersion();
    const download = await this.saveCurrentFile();
    if (!download) throw new Error('Исходный файл "DTC Definitions" не скачан');
    const content =
      await test.step(`Запомнить исходный файл [файл=${download.suggestedFilename()}, версия=${version}]`, async () => {
        const failure = await download.failure();
        if (failure) throw new Error(`Исходный файл не скачан: ${failure}`);
        await download.saveAs(originalPath);
        return readFile(originalPath);
      });
    this.originalFile = { name: download.suggestedFilename(), version, content };
    this.newFile = DtcDefinitionsUploadPage.buildDtcFile(
      `${createRunName(data.newFileBaseName)}${data.newFileExtension}`,
      version + 1,
      content,
    );
  }

  /**
   * Выбирает файл в поле загрузки страницы.
   * @param file Файл "DTC Definitions".
   */
  async selectDtcFile(file: DtcFile): Promise<void> {
    await test.step(`Выбрать файл DTC Definitions [файл=${file.name}, версия=${file.version}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: file.content,
      }));
  }

  /**
   * Нажимает "Submit" и дожидается ответа на сохранение файла.
   * @param file Загружаемый файл.
   */
  async submitDtcFile(file: DtcFile): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === data.api.upload &&
        response.request().method() === 'POST',
      { timeout: data.uploadTimeoutMs },
    );
    this.replaced = true;
    await this.click(this.submitButton);
    const response =
      await test.step(`Дождаться сохранения файла [api=${data.api.upload}, файл=${file.name}]`, () =>
        saved);
    if (!response.ok()) {
      throw new Error(
        `Файл DTC Definitions не сохранён: ${response.status()} ${await response.text()}`,
      );
    }
  }

  /**
   * Cleanup: открывает "DTC Definitions" и загружает исходный файл под его именем. Версию 10805 стенд
   * повторно не принимает, поэтому содержимое исходного файла загружается с версией больше текущей.
   */
  async restoreOriginalFile(): Promise<void> {
    const original = this.originalFile;
    if (!this.replaced || !original) return;
    await this.openDtcDefinitions();
    const current = await this.readCurrentVersion();
    const restore = DtcDefinitionsUploadPage.buildDtcFile(
      original.name,
      current + 1,
      original.content,
    );
    await this.selectDtcFile(restore);
    await this.submitDtcFile(restore);
    await this.checkText(this.fileNameLink, original.name);
    this.replaced = false;
  }

  /**
   * Сценарий AA-901235-001: после загрузки нового файла "AA-901235 DTC" и нажатия "Submit" на странице
   * сразу (без перезагрузки) показаны имя нового файла и его "File version".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUploadedFileAndVersion({
    dtcDefinitionsUploadPage: page,
    expectedResult,
  }: DtcDefinitionsUploadFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Новый файл DTC Definitions не подготовлен');
    // Шаг 1: загрузка файла "AA-901235 DTC" через поле загрузки.
    await page.selectDtcFile(newFile);
    // Шаг 2: "Submit".
    await page.submitDtcFile(newFile);
    // 2.1: имя нового файла показано на странице сразу, без перезагрузки.
    await page.checkText(page.fileNameLink, newFile.name, data.expected.newFileName);
    // 2.1: "File version" нового файла показана на странице (итоговый шаг — текст пункта 2.1).
    await page.checkText(
      page.fileVersionInfo,
      `${data.fileVersionLabel} ${newFile.version}`,
      expectedResult,
    );
  }
}

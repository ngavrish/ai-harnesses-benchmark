import { readFile } from 'node:fs/promises';
import { test, type Locator } from '@playwright/test';
import { createRunName } from '../testdata/runData.js';
import { VEHICLE_SHARING_REPLACE as data } from '../testdata/vehicleSharingReplace.js';
import {
  VehicleSharingParamsPage,
  findTagContents,
  parseFileParameters,
  type SharingParameter,
} from './VehicleSharingParamsPage.js';

type VehicleSharingReplaceFixtures = Parameters<
  Parameters<typeof import('../testdata/vehicleSharingReplaceFixtures.js').test>[2]
>[0];

/** Файл конфигурации шаринга: имя, под которым он загружается, и содержимое. */
export type ConfigurationFile = { name: string; content: string };

/**
 * Строит копию файла конфигурации, в которой в блоке Cal ID изменено одно значение параметра шаринга.
 * @param xml Содержимое исходного файла.
 * @param calId Cal ID, в блоке которого меняется значение.
 * @param from Исходное значение параметра.
 * @param to Новое значение параметра.
 * @returns Содержимое новой копии файла.
 */
export function buildChangedConfiguration(
  xml: string,
  calId: string,
  from: string,
  to: string,
): string {
  const block = [...xml.matchAll(/<configuration>[\s\S]*?<\/configuration>/g)].find((match) =>
    findTagContents(match[0].replace(/<!--[\s\S]*?-->/g, ''), 'calID').includes(calId),
  );
  if (!block || block.index === undefined) {
    throw new Error(`В файле конфигурации нет блока с Cal ID ${calId}`);
  }
  const original = `<value>${from}</value>`;
  if (!block[0].includes(original)) {
    throw new Error(`В блоке Cal ID ${calId} нет значения "${from}"`);
  }
  const changed = block[0].replace(original, `<value>${to}</value>`);
  return xml.slice(0, block.index) + changed + xml.slice(block.index + block[0].length);
}

/**
 * Страница "Vehicle Sharing Configuration" для кейса замены файла конфигурации: сохранение исходного
 * файла, загрузка новой копии кнопкой "Submit", запрос параметров шаринга и возврат исходного файла.
 */
export class VehicleSharingReplacePage extends VehicleSharingParamsPage {
  /** Исходный файл конфигурации стенда (имя на стенде и содержимое). */
  originalFile?: ConfigurationFile;

  /** Новая копия файла с изменённым значением параметра. */
  newFile?: ConfigurationFile;

  /** Новое значение параметра шаринга в копии файла. */
  newValue = '';

  /** Признак того, что на стенде загружен файл теста и исходный нужно вернуть. */
  private replaced = false;

  /**
   * Находит поле выбора файла конфигурации.
   * @returns Локатор input[type=file] страницы.
   */
  get fileInput(): Locator {
    return this.page.locator('app-vehicle-parameters input[type=file]');
  }

  /**
   * Находит кнопку "Submit".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('app-vehicle-parameters app-button')
      .filter({ hasText: data.submitButtonText });
  }

  /**
   * Выполняет Preconditions: вход администратора, открытие раздела, скачивание текущего файла
   * ("AA-901216-original"), подготовка копии "AA-901216-new" с изменённым значением параметра.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareReplaceCase(originalPath: string): Promise<void> {
    await this.prepareCase();
    const download = await this.saveConfigurationFile();
    const content =
      await test.step(`Запомнить исходный файл конфигурации [файл=${data.originalFileBaseName}]`, async () => {
        const failure = await download.failure();
        if (failure) throw new Error(`Файл конфигурации не скачан: ${failure}`);
        await download.saveAs(originalPath);
        return readFile(originalPath, 'utf-8');
      });
    this.originalFile = { name: download.suggestedFilename(), content };
    this.newValue = createRunName(data.changedValue);
    this.newFile = {
      name: `${createRunName(data.newFileBaseName)}${data.fileExtension}`,
      content: buildChangedConfiguration(content, data.calId, data.changedValue, this.newValue),
    };
  }

  /**
   * Выбирает файл конфигурации в поле загрузки страницы.
   * @param file Файл конфигурации.
   */
  async selectConfigurationFile(file: ConfigurationFile): Promise<void> {
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: Buffer.from(file.content, 'utf-8'),
      }));
  }

  /**
   * Нажимает "Submit", дожидается сохранения файла на стенде и его имени как текущего файла.
   * @param file Загружаемый файл конфигурации.
   */
  async submitConfigurationFile(file: ConfigurationFile): Promise<void> {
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
        `Файл конфигурации не сохранён: ${response.status()} ${await response.text()}`,
      );
    }
    await this.checkText(this.fileNameLink, file.name);
  }

  /**
   * Cleanup: загружает исходный файл конфигурации обратно и нажимает "Submit".
   */
  async restoreOriginalFile(): Promise<void> {
    const original = this.originalFile;
    if (!this.replaced || !original) return;
    await this.openVehicleSharingConfiguration();
    await this.selectConfigurationFile(original);
    await this.submitConfigurationFile(original);
    this.replaced = false;
  }

  /**
   * Сценарий AA-901216-001: после замены файла конфигурации параметры шаринга из запроса для Cal ID
   * совпадают с параметрами этого Cal ID в загруженном файле.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkParamsAfterReplace({
    vehicleSharingReplacePage: page,
    expectedResult,
  }: VehicleSharingReplaceFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    const fileParameters: SharingParameter[] = parseFileParameters(newFile.content, data.calId);
    // Шаг 1: загрузка файла "AA-901216-new".
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit" — на странице текущим становится загруженный файл.
    await page.submitConfigurationFile(newFile);
    // Шаг 3: запрос параметров шаринга для Cal ID.
    const requestParameters = await page.requestSharingParameters(data.calId);
    // 3.1: параметры запроса совпадают с параметрами Cal ID в загруженном файле (с новым значением).
    await page.checkDeepEqual(
      requestParameters,
      fileParameters,
      `${data.expected.paramsMatchUploaded} Новое значение: ${page.newValue}`,
      expectedResult,
    );
  }
}

import { extname } from 'node:path';
import { test } from '@playwright/test';
import { FILE_CORRECTIONS_ADDED_CAL_ID as data } from '../testdata/fileCorrectionsAddedCalId.js';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as removedCalIdData } from '../testdata/fileCorrectionsRemovedCalId.js';
import { createRunName } from '../testdata/runData.js';
import { FileCorrectionsRemovedCalIdPage } from './FileCorrectionsRemovedCalIdPage.js';
import type { ConfigurationFile, SubmitResult } from './FileCorrectionsUploadPage.js';

type FileCorrectionsAddedCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/fileCorrectionsAddedCalIdFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-901230-001: администратор загружает в блок "PERFORM FILE CORRECTIONS PARAMETER" файл "AA-901230 config"
 * с добавленной записью Cal ID F_SUPERDUTY_1112_67LCA (модуль ECM); техник A в отдельной сессии открывает вкладку
 * "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1". По решению заказчика (07.12.2026) проверяется поведение
 * стенда: файл не принят, Cal ID нет в конфигурации, опция "Perform file corrections" остаётся.
 */
export class FileCorrectionsAddedCalIdPage extends FileCorrectionsRemovedCalIdPage {
  /** Ответ стенда на "Submit" файла шага 1 (для отчёта о результате шага 2). */
  submitResult?: SubmitResult;

  /**
   * Выполняет Preconditions: вход администратора, раздел "ECU Profile Parameters", скачивание исходного файла;
   * если в нём есть записи Cal ID — загрузка копии без них и "Submit"; подготовка файла "AA-901230 config";
   * вход техника A в отдельной сессии.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareAddedCalIdCase(originalPath: string): Promise<void> {
    await this.prepareUploadCase(originalPath);
    const original = this.originalFile;
    if (!original) throw new Error('Исходный файл блока не сохранён');
    const extension = extname(original.name);
    const withoutCalId = original.content.toString('utf8').replace(data.calIdRecordPattern, '');
    if (withoutCalId !== original.content.toString('utf8')) {
      await this.removeCalIdFromConfiguration({
        name: `${createRunName(data.withoutCalIdFileBaseName)}${extension}`,
        content: Buffer.from(withoutCalId, 'utf8'),
      });
    }
    await test.step(`Запомнить файл с добавленным Cal ID [CalId=${data.calId}, модуль=${data.addedModule}]`, () => {
      if (!withoutCalId.includes(data.calIdsClosingTag)) {
        throw new Error(`В исходном файле нет списка ${data.calIdsClosingTag}`);
      }
      this.newFile = {
        name: `${createRunName(data.newFileBaseName)}${extension}`,
        content: Buffer.from(
          withoutCalId.replace(
            data.calIdsClosingTag,
            `${data.addedRecord}${data.calIdsClosingTag}`,
          ),
          'utf8',
        ),
      };
    });
    await this.logInTechnician();
  }

  /**
   * Preconditions: загружает в блок копию исходного файла без записей Cal ID и нажимает "Submit".
   * @param file Копия исходного файла без записей Cal ID.
   */
  async removeCalIdFromConfiguration(file: ConfigurationFile): Promise<void> {
    await this.selectConfigurationFile(file);
    const result = await this.submitConfigurationFile(file);
    if (result.status >= 400) {
      throw new Error(`Копия без Cal ID не принята: ${result.status} ${result.body}`);
    }
  }

  /**
   * Читает активную конфигурацию блока "PERFORM FILE CORRECTIONS PARAMETER" в сессии администратора.
   * @returns Текст XML-файла активной конфигурации.
   */
  readActiveConfiguration(): Promise<string> {
    return test.step(`Прочитать активную конфигурацию блока [api=${removedCalIdData.api.configuration}]`, async () => {
      const url = new URL(
        removedCalIdData.api.configuration,
        removedCalIdData.technicianCredentials.baseUrl,
      ).href;
      const response = await this.page.request.get(url, {
        timeout: removedCalIdData.loginTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Конфигурация не прочитана: ${response.status()}`);
      return response.text();
    });
  }

  /**
   * Сценарий AA-901230-001: загрузка файла "AA-901230 config" (добавлен Cal ID F_SUPERDUTY_1112_67LCA с модулем ECM),
   * "Submit" и вкладка "BINARIES & CONFIGURATIONS" профиля техника A "AAT-REAL ECMTCM 1". 3.1 по решению заказчика
   * (07.12.2026) проверяется по поведению стенда: файл не принят, Cal ID нет в активной конфигурации, опция
   * "Perform file corrections" с переключателем осталась в блоках ECM и TCM.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAddedCalIdOptionStays({
    fileCorrectionsAddedCalIdPage: page,
    expectedResult,
  }: FileCorrectionsAddedCalIdFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Файл "AA-901230 config" не подготовлен');
    // Шаг 1: загрузка файла "AA-901230 config" (с добавленным Cal ID) в блоке.
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit"; ответ стенда сохраняется в отчёте (ожидаемого результата у шага нет).
    const submitResult = await page.submitConfigurationFile(newFile);
    page.submitResult = submitResult;
    await test.step(`Прочитать ответ стенда на Submit [статус=${submitResult.status}]`, () => {
      test.info().annotations.push({
        type: 'submit',
        description: `${submitResult.status} ${submitResult.body}`,
      });
    });
    const configuration = await page.readActiveConfiguration();
    // Шаг 3: вкладка "BINARIES & CONFIGURATIONS" профиля в сессии техника A.
    await page.openTechnicianProfile();
    const [ecmBlock = '', tcmBlock = ''] = data.calibrationBlocks;
    // 3.1 (поведение стенда): файл с Cal ID не принят — записи Cal ID нет в активной конфигурации блока.
    await page.checkPatternAbsent(
      configuration,
      data.calIdPresencePattern,
      `активная конфигурация блока после Submit, Cal ID ${data.calId}`,
      data.expected.option,
    );
    // 3.1 (поведение стенда): в блоках ECM и TCM осталась опция "Perform file corrections" — подпись и доступный
    // переключатель включения и выключения.
    await page.checkText(
      page.getCorrectionsItem(ecmBlock).locator('app-pair-key'),
      data.optionLabel,
      data.expected.option,
    );
    await page.checkEditable(page.getCorrectionsSwitch(ecmBlock), {}, data.expected.option);
    await page.checkText(
      page.getCorrectionsItem(tcmBlock).locator('app-pair-key'),
      data.optionLabel,
      data.expected.option,
    );
    await page.checkEditable(page.getCorrectionsSwitch(tcmBlock), {}, expectedResult);
  }
}

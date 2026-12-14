import { extname } from 'node:path';
import { test } from '@playwright/test';
import { FILE_CORRECTIONS_ECM_REMOVED as data } from '../testdata/fileCorrectionsEcmRemoved.js';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as removedCalIdData } from '../testdata/fileCorrectionsRemovedCalId.js';
import { createRunName } from '../testdata/runData.js';
import { FileCorrectionsRemovedCalIdPage } from './FileCorrectionsRemovedCalIdPage.js';

type FileCorrectionsEcmRemovedFixtures = Parameters<
  Parameters<typeof import('../testdata/fileCorrectionsEcmRemovedFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-901229-001: администратор загружает в блок "PERFORM FILE CORRECTIONS PARAMETER" копию файла, в которой у
 * Cal ID F_SUPERDUTY_1112_67LCA удалён модуль ECM; техник A в отдельной сессии открывает страницу профиля
 * "AAT-REAL ECMTCM 1" и видит опцию "Perform file corrections".
 */
export class FileCorrectionsEcmRemovedPage extends FileCorrectionsRemovedCalIdPage {
  /** Число записей Cal ID, у которых в копии файла удалён модуль ECM. */
  changedRecords = 0;

  /**
   * Удаляет модуль ECM из записи Cal ID: запись без атрибута modules получает оставшийся модуль TCM, запись только
   * с ECM удаляется целиком, остальные модули записи сохраняются.
   * @param record Запись Cal ID с отступом и переводом строки.
   * @param modules Значение атрибута modules записи (нет атрибута — undefined).
   * @returns Запись без модуля ECM или пустая строка.
   */
  removeEcmFromRecord(record: string, modules: string | undefined): string {
    if (modules === undefined) {
      this.changedRecords += 1;
      return record.replace(/<calID\s*>/, `<calID modules="${data.remainingModulesByDefault}">`);
    }
    const remaining = modules
      .split(/\s+/)
      .filter((module) => module && module !== data.removedModule);
    if (remaining.length === modules.split(/\s+/).filter(Boolean).length) return record;
    this.changedRecords += 1;
    if (remaining.length === 0) return '';
    return record.replace(`modules="${modules}"`, `modules="${remaining.join(' ')}"`);
  }

  /**
   * Выполняет Preconditions: вход администратора, раздел "ECU Profile Parameters", скачивание исходного файла,
   * копия "AA-901229 config" без модуля ECM у Cal ID, вход техника A в отдельной сессии.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareEcmRemovedCase(originalPath: string): Promise<void> {
    await this.prepareUploadCase(originalPath);
    const original = this.originalFile;
    if (!original) throw new Error('Исходный файл блока не сохранён');
    await test.step(`Запомнить копию файла без модуля ECM у Cal ID [CalId=${data.calId}, модуль=${data.removedModule}]`, () => {
      const text = original.content.toString('utf8');
      const content = text.replace(data.calIdRecordPattern, (record: string, modules?: string) =>
        this.removeEcmFromRecord(record, modules),
      );
      this.newFile = {
        name: `${createRunName(data.newFileBaseName)}${extname(original.name)}`,
        content: Buffer.from(content, 'utf8'),
      };
    });
    await this.logInTechnician();
  }

  /**
   * Читает активную конфигурацию блока и проверяет, что в ней нет записи Cal ID с модулем ECM (условие шага 3,
   * не пункт Expected results: опция проверяется только для Cal ID без ECM в конфигурации).
   */
  async checkEcmAbsentInConfiguration(): Promise<void> {
    const api = removedCalIdData.api.configuration;
    const configuration =
      await test.step(`Прочитать активную конфигурацию блока [api=${api}]`, async () => {
        const url = new URL(api, removedCalIdData.technicianCredentials.baseUrl).href;
        const response = await this.page.request.get(url, {
          timeout: removedCalIdData.loginTimeoutMs,
        });
        if (!response.ok()) throw new Error(`Конфигурация не прочитана: ${response.status()}`);
        return response.text();
      });
    await this.checkPatternAbsent(
      configuration,
      data.ecmRecordPattern,
      `активная конфигурация блока без модуля ${data.removedModule} у Cal ID ${data.calId}`,
    );
  }

  /**
   * Сценарий AA-901229-001: после загрузки копии файла без модуля ECM у Cal ID F_SUPERDUTY_1112_67LCA и "Submit" на
   * странице профиля техника A "AAT-REAL ECMTCM 1" есть опция включения и выключения "Perform file corrections".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEcmCorrectionsOption({
    fileCorrectionsEcmRemovedPage: page,
    expectedResult,
  }: FileCorrectionsEcmRemovedFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    // Шаг 1: загрузка файла "AA-901229 config" (у Cal ID удалён модуль ECM) в блоке.
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit".
    await page.submitConfigurationFile(newFile);
    // Перед шагом 3: в активной конфигурации блока у Cal ID нет модуля ECM.
    await page.checkEcmAbsentInConfiguration();
    // Шаг 3: страница профиля в сессии техника A.
    await page.openTechnicianProfile();
    // 3.1: в блоке калибровочного файла ECM есть опция "Perform file corrections" — подпись и доступный
    // переключатель (включение и выключение).
    await page.checkText(
      page.getCorrectionsItem(data.ecmCalibrationBlock).locator('app-pair-key'),
      data.optionLabel,
      data.expected.option,
    );
    await page.checkEditable(
      page.getCorrectionsSwitch(data.ecmCalibrationBlock),
      {},
      expectedResult,
    );
  }
}

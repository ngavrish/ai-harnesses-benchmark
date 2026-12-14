import { readFile } from 'node:fs/promises';
import { test, type Download, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE as data } from '../testdata/cloudPidsRestrictedDownloadDelete.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.js';

type CloudPidsRestrictedDownloadDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedDownloadDeleteFixtures.js').test>[2]
>[0];

/**
 * Экранирует строку для регулярного выражения.
 * @param value Исходная строка.
 * @returns Строка с экранированными спецсимволами.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Вкладка "RESTRICTED" в сессии администратора: скачивание отдельной конфигурации по имени
 * и её удаление через модальное окно "Confirm configuration removal".
 */
export class CloudPidsRestrictedDownloadDeletePage extends CloudPidsRestrictedSortPage {
  /** Архив, из которого создана конфигурация кейса. */
  private readonly archive: ArchiveFile = data.buildArchive(data.formatConfigurationName());

  /** Файл, скачанный на шаге 1 (удаляется в Cleanup). */
  private download: Download | undefined;

  /** Имена остальных конфигураций, показанных в списке перед удалением. */
  private otherNames: string[] = [];

  /**
   * Находит строку таблицы по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getRowByName(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name', {
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(name)}\\s*$`, 'u'),
      }),
    });
  }

  /**
   * Находит строку конфигурации кейса.
   * @returns Локатор строки.
   */
  get caseRow(): Locator {
    return this.getRowByName(data.formatConfigurationName());
  }

  /**
   * Находит информационное окно "REQUEST COMPLETE" после скачивания.
   * @returns Локатор окна.
   */
  get infoModal(): Locator {
    return this.page.locator('app-info-modal');
  }

  /**
   * Находит модальное окно подтверждения удаления.
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит открытый пункт контекстного меню строки по названию.
   * @param name Название пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(name: RegExp): Locator {
    return this.page.locator('app-context-menu.open app-context-menu-item').filter({
      hasText: name,
    });
  }

  /**
   * Удаляет через API конфигурации с заданным именем.
   * @param name Имя конфигурации.
   */
  async deleteConfigurationsByName(name: string): Promise<void> {
    const ids = (await this.readRecords())
      .filter((record) => record.name === name)
      .map((record) => record.id);
    await this.deleteConfigurations(ids);
  }

  /**
   * Preconditions: вход администратором, конфигурация "AA-901304 restricted config" (с меткой
   * варианта) и хотя бы одна другая конфигурация, стартовая страница — вкладка RESTRICTED.
   */
  async prepareCase(): Promise<void> {
    const name = data.formatConfigurationName();
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
    await this.deleteConfigurationsByName(name);
    const others = (await this.readRecords()).filter((record) => record.name !== name);
    if (others.length === 0) {
      const otherName = data.formatOtherConfigurationName();
      await this.createConfiguration(data.buildArchive(otherName), otherName);
      await this.waitForProcessingFinished();
      await this.openRestrictedTab();
    }
    await this.createConfiguration(this.archive, name);
    await this.waitForProcessingFinished();
    await this.openRestrictedTab();
    await this.waitFor(this.caseRow);
  }

  /**
   * Шаг 1: нажимает имя конфигурации кейса, проверяет скачанный файл (1.1), закрывает окно
   * "REQUEST COMPLETE" и проверяет, что конфигурация осталась в списке (1.2).
   */
  async checkDownloadByName(): Promise<void> {
    const name = data.formatConfigurationName();
    const downloadEvent = this.page.waitForEvent('download', { timeout: data.pageLoadTimeoutMs });
    downloadEvent.catch(() => undefined);
    const request = this.waitForApi(data.api.download, 'POST');
    await this.click(this.caseRow.locator('.configuration-name'));
    await this.waitForOkResponse(request, `POST скачивание ${name}`);
    const download = await test.step(`Дождаться скачивания файла [конфигурация=${name}]`, () =>
      downloadEvent);
    this.download = download;
    const fileName = download.suggestedFilename();
    const bytes = await readFile(await download.path());
    await this.checkDeepEqual(
      {
        namedAfterConfiguration: fileName.startsWith(`${name}-`),
        extension: fileName.slice(fileName.lastIndexOf('.')),
        sameContent: bytes.equals(this.archive.buffer),
      },
      { namedAfterConfiguration: true, extension: '.7z', sameContent: true },
      `1.1 Скачан файл конфигурации "${name}" (${fileName}, ${bytes.length} байт)`,
      data.expected.downloaded,
    );
    await this.click(this.infoModal.locator('app-button').filter({ hasText: data.texts.ok }));
    await this.waitFor(this.infoModal, 'detached');
    await this.checkVisibility(this.caseRow, data.expected.stays);
  }

  /**
   * Шаг 2: запоминает остальные конфигурации списка, открывает контекстное меню строки кейса,
   * выбирает "Delete" и проверяет окно "Confirm configuration removal" (2.1).
   */
  async checkDeleteModalOpened(): Promise<void> {
    const name = data.formatConfigurationName();
    this.otherNames = (
      await this.configurationRows.locator('.configuration-name').allTextContents()
    )
      .map((text) => text.trim())
      .filter((text) => text !== name);
    await test.step(`Проверить остальные конфигурации [число=${this.otherNames.length}]`, () => {
      if (this.otherNames.length === 0)
        throw new Error(
          'Preconditions не выполнены: на вкладке RESTRICTED нет других конфигураций',
        );
    });
    await this.click(this.caseRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.texts.delete));
    await this.checkText(
      this.confirmModal.locator('.title'),
      data.texts.confirmTitle,
      data.expected.modalOpened,
    );
  }

  /**
   * Шаг 3: нажимает "Delete" в окне подтверждения; проверяет закрытие окна (3.1) и исчезновение
   * конфигурации кейса из списка (3.2).
   */
  async checkConfigurationDeleted(): Promise<void> {
    const removal = this.waitForApi(data.api.restricted, 'DELETE');
    await this.click(
      this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
    );
    await this.waitForOkResponse(removal, `DELETE ${data.formatConfigurationName()}`);
    await this.checkElementCount(this.confirmModal, 0, data.expected.modalClosed);
    await this.checkElementCount(this.caseRow, 0, data.expected.removed);
  }

  /**
   * 3.3: остальные конфигурации, показанные перед удалением, остаются в списке (кроме удалённых
   * за это время другими прогонами — их нет и в API стенда).
   * @param expectedResult Пункт ожидаемого результата 3.3.
   */
  async checkOtherConfigurationsStay(expectedResult: string): Promise<void> {
    const existing = new Set((await this.readRecords()).map((record) => record.name));
    const stillExisting = this.otherNames.filter((name) => existing.has(name));
    await this.checkVisibility(
      stillExisting.map((name) => this.getRowByName(name)),
      expectedResult,
    );
  }

  /** Cleanup: удаляет скачанный файл конфигурации из папки загрузок браузера. */
  async deleteDownloadedFile(): Promise<void> {
    const download = this.download;
    if (!download) return;
    await test.step(`Очистить папку загрузок от скачанного файла [файл=${download.suggestedFilename()}]`, () =>
      download.delete());
    this.download = undefined;
  }

  /** Cleanup: удаляет конфигурацию кейса, если тест не дошёл до её удаления. */
  async deleteCaseConfiguration(): Promise<void> {
    await this.deleteConfigurationsByName(data.formatConfigurationName());
  }

  /**
   * Сценарий AA-901304-001: скачивание конфигурации по имени и удаление через окно подтверждения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.3.
   */
  static async checkDownloadAndDelete({
    cloudPidsRestrictedDownloadDeletePage: page,
    expectedResult,
  }: CloudPidsRestrictedDownloadDeleteFixtures): Promise<void> {
    // Шаг 1: 1.1, 1.2.
    await page.checkDownloadByName();
    // Шаг 2: 2.1.
    await page.checkDeleteModalOpened();
    // Шаг 3: 3.1, 3.2, 3.3.
    await page.checkConfigurationDeleted();
    await page.checkOtherConfigurationsStay(expectedResult);
  }
}

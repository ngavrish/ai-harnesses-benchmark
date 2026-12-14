import { readFile } from 'node:fs/promises';
import { test, type Download, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE as data } from '../testdata/cloudPidsRestrictedDownloadDelete.w4.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.w4.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.w4.js';

type CloudPidsRestrictedDownloadDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedDownloadDeleteFixtures.w4.js').test>[2]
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
  /**
   * Имя конфигурации кейса: имя варианта; если на стенде остался одноимённый остаток другого
   * прогона, к имени добавляется метка этого прогона (остаток не трогаем).
   */
  private caseName = data.formatConfigurationName();

  /** Архив, из которого создана конфигурация кейса. */
  private archive: ArchiveFile = data.buildArchive(this.caseName);

  /** Конфигурация кейса создана этим прогоном и ещё не удалена шагом 3 (удаляется в Cleanup). */
  private ownConfigurationLeft = false;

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
    return this.getRowByName(this.caseName);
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
   * Проверяет полем поиска, есть ли на вкладке конфигурация с точным именем, и сбрасывает поиск.
   * @param name Имя конфигурации.
   * @returns true, если строка найдена.
   */
  async hasConfiguration(name: string): Promise<boolean> {
    const found = (await (await this.findRowBySearch(name)).count()) > 0;
    await this.fillConfigurationSearch('');
    return found;
  }

  /**
   * Читает с экрана имена конфигураций в списке, кроме конфигурации кейса.
   * @returns Имена остальных конфигураций.
   */
  async readOtherNames(): Promise<string[]> {
    return (await this.configurationRows.locator('.configuration-name').allTextContents())
      .map((text) => text.trim())
      .filter((text) => text !== this.caseName);
  }

  /**
   * Preconditions: вход администратором, конфигурация "AA-901304 restricted config" (с меткой
   * варианта) и хотя бы одна другая конфигурация, стартовая страница — вкладка RESTRICTED.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished();
    if (await this.hasConfiguration(this.caseName)) {
      this.caseName = `${this.caseName} ${Date.now().toString(36)}`;
      this.archive = data.buildArchive(this.caseName);
    }
    if ((await this.readOtherNames()).length === 0) {
      const otherName = data.formatOtherConfigurationName();
      await this.createConfiguration(data.buildArchive(otherName), otherName);
      await this.waitForProcessingFinished();
    }
    await this.openRestrictedTab();
    this.ownConfigurationLeft = true;
    await this.createConfiguration(this.archive, this.caseName);
    await this.waitForProcessingFinished();
    await this.openRestrictedTab();
    await this.waitFor(this.caseRow);
  }

  /**
   * Шаг 1: нажимает имя конфигурации кейса, проверяет скачанный файл (1.1), закрывает окно
   * "REQUEST COMPLETE" и проверяет, что конфигурация осталась в списке (1.2).
   */
  async checkDownloadByName(): Promise<void> {
    const name = this.caseName;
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
    this.otherNames = await this.readOtherNames();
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
    await this.waitForOkResponse(removal, `DELETE ${this.caseName}`);
    this.ownConfigurationLeft = false;
    await this.checkElementCount(this.confirmModal, 0, data.expected.modalClosed);
    await this.checkElementCount(this.caseRow, 0, data.expected.removed);
  }

  /**
   * 3.3: остальные конфигурации, показанные перед удалением, остаются в списке. Конфигурацию,
   * пропавшую из списка, ищет полем поиска: если её нет и в поиске, её удалил другой прогон.
   * @param expectedResult Пункт ожидаемого результата 3.3.
   */
  async checkOtherConfigurationsStay(expectedResult: string): Promise<void> {
    const shown: string[] = [];
    const hidden: string[] = [];
    for (const name of this.otherNames) {
      const visible = await this.getRowByName(name)
        .first()
        .waitFor({ timeout: data.rowWaitMs })
        .then(
          () => true,
          () => false,
        );
      (visible ? shown : hidden).push(name);
    }
    await this.checkVisibility(
      shown.map((name) => this.getRowByName(name)),
      expectedResult,
    );
    if (hidden.length === 0) return;
    const hiddenButExisting: string[] = [];
    for (const name of hidden) if (await this.hasConfiguration(name)) hiddenButExisting.push(name);
    await this.checkDeepEqual(
      hiddenButExisting,
      [],
      `Пропали из списка, но найдены поиском (пропали: ${hidden.join(', ')})`,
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

  /** Cleanup: удаляет через UI конфигурацию, созданную этим прогоном, если шаг 3 её не удалил. */
  async deleteCaseConfiguration(): Promise<void> {
    if (!this.ownConfigurationLeft) return;
    await this.openRestrictedTab();
    await this.deleteOwnConfiguration(this.caseName);
    this.ownConfigurationLeft = false;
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

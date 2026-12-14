import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { CLOUD_PIDS_PUBLIC_BUSY as data } from '../testdata/cloudPidsPublicBusy.w7.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.w7.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.w7.js';

type CloudPidsPublicBusyFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsPublicBusyFixtures.w7.js').test>[2]
>[0];

/** Текущая публичная конфигурация (API вкладки PUBLIC). */
type PublicConfiguration = { archiveFileName: string; id: number; version: string };

/** Статус последней попытки обработки конфигурации. */
type ProcessingStatus = { status: string | null };

/** Задержка app-button после загрузки документа (300 мс) с запасом, мс. */
const BUTTON_DELAY_MS = 400;

/**
 * Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора: загрузка
 * второй публичной конфигурации, пока применяется первая, и окно "Configuration cannot be applied".
 *
 * Шаги 1–2 выполняются в основной вкладке. В ней на время обработки "Submit" недоступна, поэтому
 * шаги 3–4 выполняются во второй вкладке PUBLIC той же сессии, открытой до начала обработки.
 */
export class CloudPidsPublicBusyPage extends CloudPidsRestrictedSortPage {
  /** Вторая вкладка PUBLIC (шаги 3–4). */
  private secondTab: Page | undefined;

  /** Исходная публичная конфигурация, зафиксированная в Preconditions. */
  private original: PublicConfiguration | undefined;

  /** Каталог со скачанным исходным архивом. */
  private originalDir: string | undefined;

  /** Путь к скачанному исходному архиву (имя файла — исходное имя конфигурации). */
  private originalPath: string | undefined;

  /**
   * Находит содержимое вкладки PUBLIC.
   * @param target Браузерная вкладка.
   * @returns Локатор вкладки.
   */
  getPublicRoot(target: Page): Locator {
    return target.locator('app-cloud-based-pids-configuration-public');
  }

  /**
   * Находит кнопку "Submit" вкладки PUBLIC.
   * @param target Браузерная вкладка.
   * @returns Локатор кнопки.
   */
  getSubmitButton(target: Page): Locator {
    return this.getPublicRoot(target).locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Находит мастер выбора способа обновления конфигурации.
   * @param target Браузерная вкладка.
   * @returns Локатор мастера.
   */
  getUpdateWizard(target: Page): Locator {
    return target.locator('app-config-update-method');
  }

  /**
   * Находит заголовок всплывающего информационного окна.
   * @param target Браузерная вкладка.
   * @returns Локатор заголовка.
   */
  getInfoModalTitle(target: Page): Locator {
    return target.locator('app-info-modal app-modal-title .title');
  }

  /**
   * Ожидает ответ API на заданной вкладке (путь без учёта регистра); слушатель подключается до действия.
   * @param target Браузерная вкладка.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод.
   * @param timeout Дедлайн ожидания, мс.
   * @returns Ожидание ответа.
   */
  waitForTabApi(target: Page, path: string, method: string, timeout: number): Promise<Response> {
    const pending = target.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Читает текущую публичную конфигурацию через API.
   * @returns Имя архива, идентификатор и версия.
   */
  readPublicConfiguration(): Promise<PublicConfiguration> {
    return test.step(`Прочитать публичную конфигурацию [путь=${data.api.public}]`, async () => {
      const response = await this.page.request.get(this.formatUrl(data.api.public));
      if (!response.ok()) throw new Error(`GET ${data.api.public}: HTTP ${response.status()}`);
      return (await response.json()) as PublicConfiguration;
    });
  }

  /**
   * Читает статус последней обработки публичной конфигурации.
   * @param id Идентификатор публичной конфигурации.
   * @returns Статус (InProgress, Completed, Failed) или null.
   */
  async readProcessingStatus(id: number): Promise<string | null> {
    const path = data.api.statusTemplate.replace(':id', String(id));
    const response = await this.page.request.get(this.formatUrl(path));
    if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
    return ((await response.json()) as ProcessingStatus).status;
  }

  /**
   * Ждёт окончания обработки публичной конфигурации.
   * @param id Идентификатор публичной конфигурации.
   */
  async waitForPublicProcessed(id: number): Promise<void> {
    await test.step(`Дождаться окончания обработки публичной конфигурации [id=${id}]`, () =>
      expect
        .poll(() => this.readProcessingStatus(id), {
          message: 'Статус обработки публичной конфигурации',
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .not.toBe(data.inProgressStatus));
  }

  /**
   * Открывает вкладку PUBLIC и ждёт, пока страница покажет текущую конфигурацию и статус.
   * @param target Браузерная вкладка.
   */
  async openPublicTab(target: Page): Promise<void> {
    const loaded = this.waitForTabApi(target, data.api.public, 'GET', data.pageLoadTimeoutMs);
    await test.step(`Открыть вкладку PUBLIC [путь=${data.routes.publicTab}]`, () =>
      target.goto(this.formatUrl(data.routes.publicTab), {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      }));
    await this.waitForOkResponse(loaded, 'GET публичная конфигурация');
    await test.step(`Дождаться статуса обработки [текст=${data.texts.fullyProcessed}]`, () =>
      this.getPublicRoot(target)
        .locator('.pids-config-status__text')
        .waitFor({ timeout: data.pageLoadTimeoutMs }));
    await test.step(`Дождаться задержки кнопок [мс=${BUTTON_DELAY_MS}]`, () =>
      target.waitForFunction((ms) => performance.now() >= ms, BUTTON_DELAY_MS));
  }

  /**
   * Скачивает исходный архив публичной конфигурации ссылкой с её именем и сохраняет его под исходным
   * именем (стенд запоминает имя загруженного файла).
   * @param name Исходное имя архива.
   */
  async saveOriginalArchive(name: string): Promise<void> {
    const dir = test.info().outputPath('aa901276-original');
    await mkdir(dir, { recursive: true });
    this.originalDir = dir;
    const pending = this.page.waitForEvent('download', { timeout: data.uploadTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.getPublicRoot(this.page).locator('.pids-config-subtitle__link'));
    const download = await test.step(`Дождаться скачивания исходного архива [имя=${name}]`, () =>
      pending);
    const path = join(dir, name);
    await test.step(`Выполнить сохранение исходного архива [файл=${name}]`, async () => {
      await download.saveAs(path);
      await download.delete();
    });
    this.originalPath = path;
  }

  /**
   * Preconditions: вход администратором, ни одна конфигурация не обрабатывается, имя и дата
   * исходной публичной конфигурации зафиксированы, исходный архив скачан, открыта вкладка PUBLIC и
   * вторая вкладка PUBLIC той же сессии.
   */
  async preparePublicBusyCase(): Promise<void> {
    await this.logIn();
    const current = await this.readPublicConfiguration();
    if (current.archiveFileName.startsWith('AA-901276-'))
      throw new Error(
        `Подготовка: публичная конфигурация ${current.archiveFileName} осталась от прошлого прогона — исходный архив неизвестен`,
      );
    await this.waitForPublicProcessed(current.id);
    await this.waitForProcessingFinished();
    const original = await this.readPublicConfiguration();
    this.original = original;
    await this.openPublicTab(this.page);
    const date = await this.getPublicRoot(this.page)
      .locator('.pids-config-subtitle__info')
      .innerText();
    await test.step(`Запомнить исходную конфигурацию [имя=${original.archiveFileName}, дата=${date}]`, () =>
      Promise.resolve());
    await this.saveOriginalArchive(original.archiveFileName);
    await this.checkText(
      this.getPublicRoot(this.page).locator('.pids-config-status__text'),
      data.texts.fullyProcessed,
    );
    this.secondTab = await this.page.context().newPage();
    await this.openPublicTab(this.secondTab);
  }

  /**
   * Выбирает архив в поле загрузки вкладки PUBLIC и ждёт его предзагрузки.
   * @param target Браузерная вкладка.
   * @param file Архив (буфер) или путь к файлу.
   */
  async selectArchive(target: Page, file: ArchiveFile | string): Promise<void> {
    const name = typeof file === 'string' ? file : file.name;
    const preUpload = this.waitForTabApi(target, data.api.preUpload, 'POST', data.uploadTimeoutMs);
    await test.step(`Выбрать файл конфигурации [файл=${name}]`, () =>
      this.getPublicRoot(target).locator('input[type=file]').setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${name}`);
    await this.waitFor(this.getSubmitButton(target).and(target.locator(':not(.disabled)')));
  }

  /**
   * Нажимает "Submit" и проходит мастер стенда до шага статистики: способ обновления →
   * "Update configuration" → "2. CONFIGURATION UPDATE STATISTICS".
   * @param target Браузерная вкладка.
   * @param method Подпись способа обновления ("Full update" или "Partial update").
   */
  async submitUntilStatistics(target: Page, method: RegExp): Promise<void> {
    const wizard = this.getUpdateWizard(target);
    await this.click(this.getSubmitButton(target));
    // Текст app-radio включает описание способа, поэтому фильтруется только подпись (label).
    await this.click(wizard.locator('app-radio label').filter({ hasText: method }));
    await this.click(
      wizard
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.texts.updateConfiguration }),
    );
    await test.step(`Дождаться шага статистики [таймаут_мс=${data.statisticsTimeoutMs}]`, () =>
      wizard
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.texts.confirm })
        .waitFor({ timeout: data.statisticsTimeoutMs }));
  }

  /**
   * Нажимает "Confirm" на шаге статистики мастера.
   * @param target Браузерная вкладка.
   */
  async confirmUpdate(target: Page): Promise<void> {
    await this.click(
      this.getUpdateWizard(target)
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.texts.confirm }),
    );
  }

  /** Шаг 1: загрузка первой публичной конфигурации (крупный действительный архив). */
  async selectLargeArchive(): Promise<void> {
    await this.selectArchive(this.page, data.buildLargeArchive());
  }

  /**
   * Шаг 2: "Submit" и мастер стенда ("Partial update" — исходные файлы конфигурации не удаляются)
   * → "Confirm"; обработка первой конфигурации начинается.
   */
  async submitLargeArchive(): Promise<void> {
    await this.submitUntilStatistics(this.page, data.texts.partialUpdate);
    const uploaded = this.waitForTabApi(
      this.page,
      data.api.partialUpload,
      'POST',
      data.uploadTimeoutMs,
    );
    await this.confirmUpdate(this.page);
    await this.waitForOkResponse(uploaded, 'POST применение первой конфигурации');
    await test.step(`Дождаться обработки первой конфигурации [текст=${data.texts.processing.source}]`, () =>
      this.getPublicRoot(this.page)
        .locator('.pids-config-status__text')
        .filter({ hasText: data.texts.processing })
        .waitFor({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Проверяет, что первая конфигурация ещё обрабатывается (условие шагов 3–4).
   */
  async checkLargeStillProcessing(): Promise<void> {
    const id = this.original?.id ?? 0;
    const status = await this.readProcessingStatus(id);
    await test.step(`Проверить обработку первой конфигурации [статус=${status}]`, () => {
      if (status !== data.inProgressStatus)
        throw new Error(
          'Подготовка данных: обработка первой конфигурации завершилась до "Confirm" — увеличьте архив',
        );
    });
  }

  /**
   * Шаг 3: пока первая конфигурация обрабатывается, загрузка второй публичной конфигурации.
   */
  async selectSecondArchive(): Promise<void> {
    if (!this.secondTab) throw new Error('Нет второй вкладки PUBLIC');
    await this.checkLargeStillProcessing();
    await this.selectArchive(this.secondTab, data.buildSecondArchive());
  }

  /**
   * Шаг 4: "Submit" (мастер стенда → "Confirm"); проверяет окно "Configuration cannot be applied" (4.1).
   * @param expectedResult Пункт ожидаемого результата 4.1.
   */
  async checkSecondSubmitRejected(expectedResult: string): Promise<void> {
    const tab = this.secondTab;
    if (!tab) throw new Error('Нет второй вкладки PUBLIC');
    await this.submitUntilStatistics(tab, data.texts.partialUpdate);
    await this.checkLargeStillProcessing();
    await this.confirmUpdate(tab);
    await this.checkText(this.getInfoModalTitle(tab), data.texts.cannotApplyTitle, expectedResult);
  }

  /** Закрывает окно "Configuration cannot be applied" и вторую вкладку. */
  async closeSecondTab(): Promise<void> {
    const tab = this.secondTab;
    if (!tab) return;
    this.secondTab = undefined;
    const ok = tab
      .locator('app-info-modal app-modal-footer app-button')
      .filter({ hasText: data.texts.ok });
    if (await ok.isVisible()) await this.click(ok);
    await test.step(`Закрыть вторую вкладку [путь=${data.routes.publicTab}]`, () => tab.close());
  }

  /**
   * Cleanup: ждёт окончания обработки первой конфигурации, загружает исходный архив, "Submit" →
   * "Full update" → "Confirm" и ждёт "Configuration is fully processed". Выполняется, только если
   * публичная конфигурация изменилась.
   */
  async restoreOriginalConfiguration(): Promise<void> {
    const original = this.original;
    const path = this.originalPath;
    if (!original || !path) return;
    const current = await this.readPublicConfiguration();
    if (current.version === original.version) return;
    await this.waitForPublicProcessed(current.id);
    await this.openPublicTab(this.page);
    await this.checkText(
      this.getPublicRoot(this.page).locator('.pids-config-status__text'),
      data.texts.fullyProcessed,
    );
    await this.selectArchive(this.page, path);
    await this.submitUntilStatistics(this.page, data.texts.fullUpdate);
    const uploaded = this.waitForTabApi(
      this.page,
      data.api.fullUpload,
      'POST',
      data.uploadTimeoutMs,
    );
    await this.confirmUpdate(this.page);
    await this.waitForOkResponse(uploaded, 'POST возврат исходной конфигурации');
    await this.waitForPublicProcessed(current.id);
    await this.openPublicTab(this.page);
    await this.checkText(
      this.getPublicRoot(this.page).locator('.pids-config-status__text'),
      data.texts.fullyProcessed,
    );
    const restored = await this.readPublicConfiguration();
    await this.checkEqual(
      restored.archiveFileName,
      original.archiveFileName,
      'Имя исходной конфигурации',
    );
  }

  /** Удаляет скачанный исходный архив. */
  async deleteOriginalArchive(): Promise<void> {
    const dir = this.originalDir;
    if (!dir) return;
    await test.step(`Очистить скачанные файлы [каталог=${dir}]`, () =>
      rm(dir, { recursive: true, force: true }));
  }

  /**
   * Сценарий AA-901276-001: вторая публичная конфигурация во время применения первой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 4.1.
   */
  static async checkSecondUploadRejected({
    cloudPidsPublicBusyPage: page,
    expectedResult,
  }: CloudPidsPublicBusyFixtures): Promise<void> {
    // Шаг 1.
    await page.selectLargeArchive();
    // Шаг 2.
    await page.submitLargeArchive();
    // Шаг 3.
    await page.selectSecondArchive();
    // Шаг 4: 4.1.
    await page.checkSecondSubmitRejected(expectedResult);
  }
}

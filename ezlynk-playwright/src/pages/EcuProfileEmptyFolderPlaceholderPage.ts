import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_EMPTY_FOLDER_PLACEHOLDER as data } from '../testdata/ecuProfileEmptyFolderPlaceholder.js';
import {
  PROFILE_FOLDER_BREADCRUMBS as routes,
  type BreadcrumbsTab,
} from '../testdata/profileFolderBreadcrumbs.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderBreadcrumbsPage } from './ProfileFolderBreadcrumbsPage.w5.js';

type EmptyFolderPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEmptyFolderPlaceholderFixtures.js').test>[2]
>[0];

/** Пустые вложенные папки первой папки Cal ID на вкладках PUBLIC и DRAFT и их плейсхолдер (AA-900314-001). */
export class EcuProfileEmptyFolderPlaceholderPage extends ProfileFolderBreadcrumbsPage {
  /** Вкладки, на которых тест создал свою папку (для Cleanup). */
  readonly createdTabs = new Set<BreadcrumbsTab>();

  /**
   * Находит все отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит текст-описание вкладки в плейсхолдере пустой папки (первый абзац).
   * @returns Локатор первого абзаца плейсхолдера.
   */
  get placeholderParagraph(): Locator {
    return this.page
      .locator('app-ecu-profile-explorer-empty-placeholder .block .paragraph')
      .first();
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку папки.
   * @param name Имя папки.
   */
  async scrollToFolderRow(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    await test.step(`Прокрутить таблицу до строки папки [папка=${name}]`, async () => {
      await expect(async () => {
        if ((await row.count()) > 0) return;
        const lastRow = this.listRows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.wheelStepPx);
        await expect(row).toHaveCount(1, { timeout: data.scrollWaitMs });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Создаёт папку кейса в корне Cal ID на вкладке через "+ New" → "Create folder" (подготовка).
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async createOwnFolder(tab: BreadcrumbsTab): Promise<void> {
    await this.openCalIdTab(tab);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.folders[tab]);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === routes.createFolderApi &&
        response.ok(),
    );
    await this.click(this.getFooterButton('Create'));
    await created;
    this.createdTabs.add(tab);
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Удаляет созданные тестом папки через 3dot → "Delete" (только имена с меткой текущего прогона).
   */
  async deleteOwnFolders(): Promise<void> {
    for (const tab of [...this.createdTabs]) {
      const name = data.folders[tab];
      if (!isRunName(name)) continue;
      await this.openCalIdTab(tab);
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
      this.createdTabs.delete(tab);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, пустые папки кейса на PUBLIC и DRAFT,
   * старт на странице первой папки Cal ID вкладки PUBLIC.
   */
  async prepareOwnFolders(): Promise<void> {
    await this.logIn();
    await this.readFirstCalId();
    await this.createOwnFolder('public');
    await this.createOwnFolder('draft');
    await this.openCalIdTab('public');
  }

  /**
   * Открывает папку кейса из таблицы текущего корня Cal ID и дожидается её страницы.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openOwnFolder(tab: BreadcrumbsTab): Promise<void> {
    const name = data.folders[tab];
    await this.scrollToFolderRow(name);
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await this.waitFor(this.lastCrumb.filter({ hasText: name }));
  }

  /**
   * Открывает вкладку DRAFT раздела "ECU Profiles" и папку того же Cal ID через UI.
   */
  async openDraftCalId(): Promise<void> {
    await this.click(this.ecuProfilesMenuItem);
    await this.waitFor(this.getTab('draft'));
    const tabListed = this.waitForTabList('draft');
    await this.click(this.getTab('draft'));
    await test.step(`Дождаться списка Cal ID [путь=${routes.buildListApi('draft')}]`, () =>
      tabListed);
    const rootListed = this.waitForTabList('draft', this.calId);
    await this.click(this.getCalIdCell(this.calId));
    await test.step(`Дождаться списка папки [путь=${routes.buildListApi('draft', this.calId)}]`, () =>
      rootListed);
  }

  /**
   * Сценарий AA-900314-001: пустые вложенные public- и draft-папки показывают плейсхолдер своей вкладки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyFolderPlaceholders({
    placeholderPage: page,
    expectedResult,
  }: EmptyFolderPlaceholderFixtures): Promise<void> {
    // Шаг 1: открыть "AA-900314 public folder".
    await page.openOwnFolder('public');
    await page.checkText(
      page.placeholderParagraph,
      data.placeholderText.public,
      data.expected.publicPlaceholder,
    );

    // Шаг 2: вкладка DRAFT, папка того же Cal ID и "AA-900314 draft folder".
    await page.openDraftCalId();
    await page.openOwnFolder('draft');
    await page.checkText(page.placeholderParagraph, data.placeholderText.draft, expectedResult);
  }
}

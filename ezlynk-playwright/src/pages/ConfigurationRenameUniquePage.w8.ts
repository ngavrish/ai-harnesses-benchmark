import { test, type Page } from '@playwright/test';
import { CONFIGURATION_RENAME_UNIQUE as data } from '../testdata/configurationRenameUnique.w8.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationRenameWizardPage } from './ConfigurationRenameWizardPage.w8-1.js';

type ConfigurationRenameUniqueFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRenameUniqueFixtures.w8.js').test>[2]
>[0];

/**
 * Переименование своей custom-конфигурации техника A в уникальное имя (AA-900655-001): после
 * сохранения конфигурация сразу показывает новое имя. Preconditions создают свою Custom ECM-конфигурацию,
 * Cleanup переименовывает её обратно и удаляет.
 */
export class ConfigurationRenameUniquePage extends ConfigurationRenameWizardPage {
  /** Новое уникальное имя конфигурации с меткой прогона. */
  readonly renamedName: string;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
    this.renamedName = data.buildRenamedName(attempt);
  }

  /**
   * Нажимает "Rename" в визарде и дожидается ответа стенда на запрос переименования.
   * @returns Признак успешного ответа (true — имя сохранено).
   */
  async submitRename(): Promise<boolean> {
    const renamed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        data.api.rename.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    renamed.catch(() => undefined);
    await this.click(this.renameSubmitButton);
    return test.step(`Дождаться ответа на переименование [путь=${data.api.rename}]`, async () =>
      (await renamed).ok());
  }

  /**
   * Cleanup: если конфигурация переименована, повторяет 3dot → "Rename" и возвращает исходное имя.
   */
  async restoreOriginalName(): Promise<void> {
    if (!isRunName(this.renamedName) || !isRunName(this.customConfigName)) return;
    if ((await this.findLastCrumb(this.renamedName).count()) === 0) return;
    await this.openPageMenu();
    await this.openRenameWizard();
    await this.fill(this.renameInput, this.customConfigName);
    const saved = await this.submitRename();
    await this.checkEqual(saved, true, `имя ${this.customConfigName} восстановлено`);
    await this.waitFor(this.renameWizard, 'detached');
    await this.waitFor(this.findLastCrumb(this.customConfigName));
  }

  /**
   * Сценарий AA-900655-001: 3dot (1.1) → "Rename" (2.1) → новое имя (3.1) → сохранить (4.1).
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 4.1.
   */
  static async checkRenameToUniqueName({
    configurationRenameUniquePage: page,
    expectedResult,
  }: ConfigurationRenameUniqueFixtures): Promise<void> {
    const ownName = page.customConfigName;
    const newName = page.renamedName;
    // Шаг 1: кнопка 3dot — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.renameOption, data.expected.menu);
    // Шаг 2: опция "Rename" — 2.1, визард с текущим именем.
    await page.openRenameWizard();
    await page.checkVisibility(page.renameWizard, data.expected.wizard);
    await page.checkValue(page.renameInput, data.buildStrictPattern(ownName), data.expected.wizard);
    // Шаг 3: заменить имя — 3.1.
    await page.fill(page.renameInput, newName);
    await page.checkValue(page.renameInput, data.buildStrictPattern(newName), data.expected.input);
    await page.checkValue(
      page.renameInput,
      new RegExp(`^${data.caseRenamedName} `),
      data.expected.input,
    );
    // Шаг 4: сохранить — 4.1, конфигурация показывает новое имя.
    const saved = await page.submitRename();
    await page.checkEqual(saved, true, 'стенд сохранил новое имя', expectedResult);
    await page.checkElementCount(page.renameWizard, 0, expectedResult);
    await page.checkElementCount(page.findLastCrumb(ownName), 0, expectedResult);
    await page.checkVisibility(page.findLastCrumb(newName), expectedResult);
  }
}

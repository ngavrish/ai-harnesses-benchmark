import { test, type Locator } from '@playwright/test';
import { DEMO_LINK_DISCLAIMER as data } from '../testdata/demoLinkDisclaimer.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.w7.js';

type DemoLinkDisclaimerFixtures = Parameters<
  Parameters<typeof import('../testdata/demoLinkDisclaimerFixtures.w7.js').test>[2]
>[0];

/** Адрес открытого demo-профиля и время его создания, записанные в Preconditions. */
export type DemoRecord = { url: string; createdAt: number };

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Визард "View demo" строки Cal ID (шаги 2–4) и дисклеймер ECU Editor demo-профиля.
 */
export class DemoLinkDisclaimerPage extends DemoBinaryRequiredPage {
  /** Адрес и время создания demo-профиля этого прогона. */
  protected record: DemoRecord | undefined;

  /**
   * Находит Default-конфигурацию шага "3. Select configuration".
   * @returns Локатор строки конфигурации; выбранная получает класс check.
   */
  get defaultConfig(): Locator {
    return this.wizardStep.locator('[test-id$="_default-config"]');
  }

  /**
   * Находит дисклеймер demo-профиля в ECU Editor.
   * @returns Локатор окна дисклеймера.
   */
  get disclaimer(): Locator {
    return this.page.locator('.demo-disclaimer-container');
  }

  /**
   * Находит заголовок дисклеймера.
   * @returns Локатор заголовка окна.
   */
  get disclaimerTitle(): Locator {
    return this.disclaimer.locator('.modal-header h4');
  }

  /**
   * Находит текст дисклеймера.
   * @returns Локатор содержимого окна.
   */
  get disclaimerContent(): Locator {
    return this.disclaimer.locator('.modal-body .content');
  }

  /**
   * Находит кнопку "Cancel" дисклеймера.
   * @returns Локатор кнопки.
   */
  get disclaimerCancelButton(): Locator {
    return this.disclaimer
      .locator('.modal-footer button')
      .filter({ hasText: buildExactPattern(data.disclaimer.cancel) });
  }

  /**
   * Дожидается активного шага визарда с заголовком.
   * @param title Заголовок шага в DOM.
   */
  async waitForStep(title: string): Promise<void> {
    await this.waitFor(this.wizardStepTitle.filter({ hasText: buildExactPattern(title) }));
  }

  /**
   * Закрывает дисклеймер кнопкой "Cancel" и дожидается выхода из ECU Editor.
   */
  async closeDisclaimer(): Promise<void> {
    await this.click(this.disclaimerCancelButton);
    await test.step(`Дождаться выхода из редактора [путь=${data.editorPathPrefix}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(data.editorPathPrefix), {
        timeout: data.openTimeoutMs,
      }));
  }

  /**
   * Выполняет Preconditions: вход техником A; на вкладке PUBLIC 3dot строки Cal ID → "View demo",
   * визард пройден до открытия demo-профиля; адрес и время создания записаны. Дисклеймер, показанный при
   * создании, закрывается "Cancel", чтобы шаг 1 открывал записанный адрес заново.
   */
  async prepareCase(): Promise<void> {
    await this.prepareSession('public');
    await this.click(this.calIdMenuButton);
    await this.clickViewDemo();
    await this.waitForWizardLoaded();
    await this.clickNext();
    await this.waitForStep(data.stepTitles.binary);
    await this.click(this.findBinaryItem(data.baseline));
    await this.clickNext();
    await this.waitForStep(data.stepTitles.configuration);
    await this.click(this.defaultConfig);
    await this.waitFor(this.defaultConfig.and(this.page.locator('.check')));
    await this.clickNext();
    await this.waitForStep(data.stepTitles.viewDemo);
    await this.click(this.findWizardButton('Open'));
    await test.step(`Дождаться открытия demo-профиля [адрес=${data.editorUrlPattern}]`, () =>
      this.page.waitForURL(data.editorUrlPattern, { timeout: data.openTimeoutMs }));
    const createdAt = Date.now();
    await this.waitFor(this.disclaimer);
    this.record = { url: this.page.url(), createdAt };
    await this.closeDisclaimer();
  }

  /**
   * Выполняет шаг 1: вставляет записанный адрес demo-профиля в адресную строку.
   * @returns Записанный адрес и время создания.
   */
  async openRecordedLink(): Promise<DemoRecord> {
    const record = this.record;
    if (!record) throw new Error('Адрес demo-профиля не записан в Preconditions');
    await this.checkBelow(
      Date.now() - record.createdAt,
      data.linkLifetimeMs,
      'время от создания demo-профиля до шага 1, мс',
    );
    await this.goto(this.page, record.url);
    return record;
  }

  /**
   * Выполняет Cleanup: закрывает дисклеймер кнопкой "Cancel", если он открыт.
   */
  async cleanUpCase(): Promise<void> {
    if (!(await this.disclaimer.isVisible())) return;
    await this.closeDisclaimer();
  }

  /**
   * Сценарий AA-900749-001: записанный адрес demo-профиля открывается в адресной строке — отображается
   * дисклеймер о демонстрационном использовании.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoLinkDisclaimer({
    demoLinkDisclaimerPage: demoPage,
    expectedResult,
  }: DemoLinkDisclaimerFixtures): Promise<void> {
    // Шаг 1: записанный адрес demo-профиля в адресной строке.
    const record = await demoPage.openRecordedLink();
    await demoPage.checkUrl(demoPage.page, record.url, {}, data.expected.disclaimer);
    await demoPage.checkVisibility(demoPage.disclaimer, data.expected.disclaimer);
    await demoPage.checkText(
      demoPage.disclaimerTitle,
      buildExactPattern(data.disclaimer.title),
      data.expected.disclaimer,
    );
    await demoPage.checkTextContains(
      demoPage.disclaimerContent,
      data.disclaimer.demoOnly,
      expectedResult,
    );
  }
}

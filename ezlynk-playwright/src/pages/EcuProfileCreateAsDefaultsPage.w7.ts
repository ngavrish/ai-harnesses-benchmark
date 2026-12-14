import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CREATE_AS_DEFAULTS as data } from '../testdata/ecuProfileCreateAsDefaults.w7.js';
import { EcuProfileRateTagChoicePage } from './EcuProfileRateTagChoicePage.w7-1.js';

type CreateAsDefaultsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCreateAsDefaultsFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента без учёта регистра.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Шаг "6. Create as" визарда "Add ECU Profile" и подготовка кейса AA-900419-001.
 * Только UI: состояние тогглов и чекбокса читается с экрана, профиль не создаётся,
 * поэтому уборка лишь закрывает визард и удаляет скачанный файл.
 */
export class EcuProfileCreateAsDefaultsPage extends EcuProfileRateTagChoicePage {
  /**
   * Находит тоггл "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит подпись тоггла шага "6. Create as".
   * @param radio Локатор переключателя.
   * @returns Локатор подписи.
   */
  getToggleLabel(radio: Locator): Locator {
    return radio.locator('label .text');
  }

  /**
   * Находит точку выбора тоггла шага "6. Create as"; выбранная точка получает класс checked.
   * @param radio Локатор переключателя.
   * @returns Локатор точки.
   */
  getToggleDot(radio: Locator): Locator {
    return radio.locator('label .dot');
  }

  /**
   * Находит иконку чекбокса "Open in Editor"; включённая иконка получает класс checked.
   * @returns Локатор иконки.
   */
  get openInEditorIcon(): Locator {
    return this.openInEditorBox.locator('.icon');
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла и визард на шаге "5. Add details".
   */
  async prepareCreateAsDefaultsCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    await this.openDetailsStep(data.profileName);
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpCreateAsDefaultsCase(): Promise<void> {
    await cleanUpAll([() => this.closeCreationWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900419-001: после "Next" на шаге "5. Add details" открывается шаг "6. Create as"
   * с выбранным "DRAFT PROFILE" и включённым "Open in Editor".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCreateAsDefaults({
    createAsDefaultsPage: page,
    expectedResult,
  }: CreateAsDefaultsFixtures): Promise<void> {
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));

    // Шаг 1: кнопка "Next".
    await page.openNextWizardStep(data.stepTitles.createAs);

    // 1.1: открыт шаг "6. Create as".
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.createAs),
      data.expected.createAsStep,
    );

    // 1.2: тогглы "DRAFT PROFILE" и "PUBLIC PROFILE", выбран "DRAFT PROFILE".
    await page.checkText(
      page.getToggleLabel(page.draftProfileRadio),
      formatExactText(data.toggleLabels.draft),
      data.expected.draftSelected,
    );
    await page.checkText(
      page.getToggleLabel(page.publicProfileRadio),
      formatExactText(data.toggleLabels.public),
      data.expected.draftSelected,
    );
    await page.checkClass(
      page.getToggleDot(page.draftProfileRadio),
      /\bchecked\b/,
      data.expected.draftSelected,
    );
    await page.checkAttribute(
      page.getToggleDot(page.publicProfileRadio),
      'class',
      /\bchecked\b/,
      { not: true },
      data.expected.draftSelected,
    );

    // 1.3: чекбокс "Open in Editor" включён.
    await page.checkText(
      page.openInEditorBox.locator('.content'),
      formatExactText(data.openInEditorLabel),
      data.expected.openInEditorOn,
    );
    await page.checkClass(page.openInEditorIcon, /\bchecked\b/, expectedResult);
  }
}

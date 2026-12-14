import { test, type Locator } from '@playwright/test';
import { NEW_SHARE_NEXT_ENABLED as data } from '../testdata/newShareNextEnabled.js';
import { SharingToTechsPage } from './SharingToTechsPage.w7.js';

type NewShareNextEnabledFixtures = Parameters<
  Parameters<typeof import('../testdata/newShareNextEnabledFixtures.js').test>[2]
>[0];

/** Класс кнопки app-button в неактивном состоянии. */
const DISABLED_CLASS = /(^|\s)disabled(\s|$)/;

/** Класс кнопки app-button в активном состоянии (без класса disabled). */
const ENABLED_CLASS = /^(?!.*(^|\s)disabled(\s|$)).*$/;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка "SHARED BY ME" техника A и шаг "1. CHOOSE TECHNICIAN" визарда "NEW SHARE". */
export class NewShareNextEnabledPage extends SharingToTechsPage {
  /** Email техника B из окружения; читается в Preconditions. */
  private technicianBEmail = '';

  /**
   * Находит хост-компонент визарда "NEW SHARE" (отсоединяется от DOM при закрытии).
   * @returns Локатор компонента визарда.
   */
  get wizardHost(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.wizardHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка "NEW SHARE".
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активный шаг в цепочке шагов визарда.
   * @returns Локатор названия текущего шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get currentStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.currentStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.nextText) });
  }

  /**
   * Находит кнопку "Cancel" текущего шага визарда.
   * @returns Локатор кнопки "Cancel".
   */
  get cancelButton(): Locator {
    return this.currentStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.cancelText) });
  }

  /**
   * Находит окно подтверждения "CANCEL SHARING".
   * @returns Локатор окна подтверждения.
   */
  get cancelSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', {
        hasText: formatExactText(data.cancelSharingTitle),
      }),
    });
  }

  /**
   * Находит кнопку "Yes" окна "CANCEL SHARING".
   * @returns Локатор кнопки подтверждения.
   */
  get cancelSharingYesButton(): Locator {
    return this.cancelSharingModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.confirmYesText) });
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Preconditions: вход техником A и стартовая вкладка "SHARED BY ME" с доступной кнопкой "New share".
   */
  async prepareSharedByMe(): Promise<void> {
    // Email техника B читается до входа: без переменной окружения кейс падает на подготовке.
    this.technicianBEmail = data.readTechnicianBEmail();
    await this.prepareCase();
    await this.openSharingToTechs();
    await this.waitFor(this.newShareButton);
    // Пока список шар догружается, глобальный спиннер перехватывает клики.
    await test.step(`Дождаться загрузки списка шар [таймаут_мс=${data.loadTimeoutMs}]`, () =>
      this.globalSpinner.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs }));
  }

  /**
   * Вводит Email техника B и дожидается ответа подсказок Email, после которого стенд обновляет кнопку "Next".
   */
  async fillTechnicianBEmail(): Promise<void> {
    const suggested = this.waitForResponse(this.page, data.api.technicianEmails);
    await this.fill(this.technicianEmailInput, this.technicianBEmail, { sensitive: true });
    await suggested;
  }

  /**
   * Cleanup: закрывает визард "NEW SHARE" кнопкой Cancel и подтверждает "CANCEL SHARING" кнопкой Yes,
   * если визард открыт; окно подтверждения, оставшееся открытым, сразу подтверждается.
   */
  async closeNewShareWizard(): Promise<void> {
    await test.step(`Закрыть визард без создания шары [визард=${data.wizardTitle}, подтверждение=${data.cancelSharingTitle}]`, async () => {
      if (!(await this.wizardHost.count())) return;
      if (!(await this.cancelSharingModal.count())) {
        await this.waitFor(this.globalSpinner, 'hidden');
        await this.click(this.cancelButton);
        // Визард с пустым шагом может закрыться и без подтверждения.
        await Promise.race([
          this.cancelSharingModal.waitFor({ timeout: data.loadTimeoutMs }),
          this.wizardHost.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }),
        ]);
      }
      if (await this.cancelSharingModal.count()) await this.click(this.cancelSharingYesButton);
      await this.waitFor(this.wizardHost, 'detached');
    });
  }

  /**
   * Сценарий AA-900851-001: "New share" открывает визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN",
   * после ввода Email техника B кнопка "Next" становится активной.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNextEnabledForTechnician({
    newShareNextEnabledPage: page,
    expectedResult,
  }: NewShareNextEnabledFixtures): Promise<void> {
    const expected11 = data.expected.wizardOpened;

    // Шаг 1: кнопка "New share".
    await page.click(page.newShareButton);

    // 1.1: визард "NEW SHARE" открыт на шаге "1. CHOOSE TECHNICIAN".
    await page.checkVisibility(page.wizard, expected11);
    await page.checkText(page.wizardTitle, formatExactText(data.wizardTitle), expected11);
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.chooseTechnicianStep),
      expected11,
    );
    // Шаг 1 открыт в исходном состоянии: поле Email пустое, "Next" неактивна — иначе 2.1 ничего не доказывает.
    await page.checkVisibility(page.technicianEmailInput, expected11);
    await page.checkValue(page.technicianEmailInput, '', expected11);
    await page.checkClass(page.nextButton, DISABLED_CLASS, expected11);

    // Шаг 2: Email техника B в поле "Enter technician email".
    await page.fillTechnicianBEmail();

    // 2.1: кнопка "Next" активна.
    await page.checkClass(page.nextButton, ENABLED_CLASS, expectedResult);
  }
}

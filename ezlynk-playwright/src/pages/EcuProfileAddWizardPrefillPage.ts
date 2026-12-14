import { test, type Locator, type Response } from '@playwright/test';
import {
  ECU_PROFILE_ADD_WIZARD_PREFILL as data,
  type WizardFieldLabel,
} from '../testdata/ecuProfileAddWizardPrefill.js';
import { EcuProfileCalIdMenuPage } from './EcuProfileCalIdMenuPage.js';

type AddWizardPrefillFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddWizardPrefillFixtures.js').test>[2]
>[0];

/** Запись Cal ID из списка вкладки PUBLIC (только поля, которые показывает шаг 1 визарда). */
type CalIdRecord = {
  calId?: string;
  make?: { name?: string };
  yearRange?: { value?: string };
  modelRange?: { name?: string };
  engine?: { name?: string };
  transmission?: { name?: string };
};

/** Данные выбранного Cal ID для сверки: значения полей шага 1 и столбец "Applicable Vehicles". */
type CalIdData = { fields: Record<WizardFieldLabel, string>; applicableVehicles: string };

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Схлопывает пробелы текста ячейки или поля.
 * @param text Текст элемента.
 * @returns Текст без пробелов по краям и с одиночными пробелами внутри.
 */
function formatSpaces(text: string | null): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/** Вкладка PUBLIC раздела "ECU Profiles": визард "Add ECU Profile" первой папки Cal ID. */
export class EcuProfileAddWizardPrefillPage extends EcuProfileCalIdMenuPage {
  private calIdData?: CalIdData;

  /**
   * Возвращает данные первой папки Cal ID, записанные при подготовке.
   * @returns Значения полей шага 1 и текст столбца "Applicable Vehicles".
   */
  get calIdValues(): CalIdData {
    if (!this.calIdData) throw new Error('Данные Cal ID не записаны: подготовка не выполнена');
    return this.calIdData;
  }

  /**
   * Находит хост визарда создания ECU-профиля.
   * @returns Локатор хоста визарда.
   */
  get wizardHost(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит отображаемые шаги визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активных шагов.
   */
  get activeWizardStep(): Locator {
    return this.wizardHost.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка (заглавные буквы рисует CSS).
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит видимый крестик закрытия визарда.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.wizardHost.locator('app-modal-close-button:visible').first();
  }

  /**
   * Находит ячейку "Applicable Vehicles" строки первой папки.
   * @returns Локатор ячейки.
   */
  get applicableVehiclesCell(): Locator {
    return this.folderRow.locator('.applicable-vehicles');
  }

  /**
   * Находит значение поля активного шага визарда по подписи.
   * @param label Подпись поля.
   * @returns Локатор значения поля.
   */
  getFieldValue(label: WizardFieldLabel): Locator {
    return this.activeWizardStep
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: formatExactText(label) }) })
      .locator('app-pair-content');
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)", запись первой папки Cal ID,
   * её записи из списка вкладки и текста столбца "Applicable Vehicles"; визарда ещё нет.
   */
  override async prepareCase(): Promise<void> {
    const listResponse = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        const skip = url.searchParams.get('skip');
        return (
          response.request().method() === 'GET' &&
          url.pathname.toLowerCase() === data.publicListApi.toLowerCase() &&
          (skip === null || skip === '0')
        );
      },
      // Слушатель ставится до входа: вход и открытие вкладки укладываются в тайм-аут теста.
      { timeout: data.testTimeoutMs },
    );
    listResponse.catch(() => undefined);
    await super.prepareCase();
    this.calIdData = await this.collectCalIdData(await listResponse);
    await this.waitFor(this.wizardHost, 'detached');
  }

  /**
   * Записывает значения полей первой папки из ответа списка и текст её столбца "Applicable Vehicles".
   * @param response Ответ первой страницы списка вкладки PUBLIC.
   * @returns Данные Cal ID для сверки шага 2.
   */
  private collectCalIdData(response: Response): Promise<CalIdData> {
    const { calId } = this.folder;
    return test.step(`Запомнить данные Cal ID из списка [CalId=${calId}]`, async () => {
      const body = (await response.json()) as { records?: { value?: CalIdRecord }[] };
      const record = body.records?.find((item) => item.value?.calId === calId)?.value;
      if (!record) throw new Error(`Данные кейса: в списке PUBLIC нет записи Cal ID ${calId}`);
      const fields: Record<WizardFieldLabel, string> = {
        Make: formatSpaces(record.make?.name ?? null),
        Years: formatSpaces(record.yearRange?.value ?? null),
        Model: formatSpaces(record.modelRange?.name ?? null),
        Engine: formatSpaces(record.engine?.name ?? null),
        Transmission: formatSpaces(record.transmission?.name ?? null),
        'Cal ID': formatSpaces(record.calId ?? null),
      };
      const blank = data.fieldLabels.filter((label) => fields[label] === '');
      if (blank.length > 0)
        throw new Error(`Данные кейса: у Cal ID ${calId} пустые поля ${blank.join(', ')}`);
      const applicableVehicles = formatSpaces(await this.applicableVehiclesCell.textContent());
      if (!applicableVehicles)
        throw new Error(`Данные кейса: у Cal ID ${calId} пустой столбец Applicable Vehicles`);
      return { fields, applicableVehicles };
    });
  }

  /**
   * Нажимает кнопку "Add ECU Profile" первой папки.
   * Отсутствие визарда не бросает ошибку здесь: его фиксирует проверка 2.1.
   */
  async clickAddProfile(): Promise<void> {
    await this.click(this.addProfileButton);
  }

  /**
   * Читает значения полей "Years", "Model", "Engine" активного шага, соединённые пробелом,
   * в формате столбца "Applicable Vehicles".
   * @returns Текст полей шага 1 в формате столбца.
   */
  readVehicleSummary(): Promise<string> {
    return test.step(`Прочитать поля Years Model Engine визарда [локатор=${this.activeWizardStep}]`, async () => {
      const parts: string[] = [];
      for (const label of ['Years', 'Model', 'Engine'] as const)
        parts.push(formatSpaces(await this.getFieldValue(label).textContent()));
      return parts.join(' ');
    });
  }

  /**
   * Выполняет Cleanup: закрывает визард крестиком без создания профиля.
   */
  async closeWizard(): Promise<void> {
    if ((await this.wizardHost.count()) === 0) return;
    // Спиннер загрузки визарда перехватывает клик по крестику.
    await test.step(`Дождаться скрытия спиннера [локатор=${this.visibleSpinner}]`, () =>
      this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
    await this.click(this.wizardCloseButton);
    await test.step(`Дождаться закрытия визарда [локатор=${this.wizardHost}]`, () =>
      this.wizardHost.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
  }

  /**
   * Сценарий AA-900268-001: ховер по первой папке Cal ID показывает "Add ECU Profile" (1.1);
   * кнопка открывает визард на шаге "1. Review applicable vehicles" (2.1) с полями Make, Years,
   * Model, Engine, Transmission и Cal ID выбранного Cal ID (2.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAddWizardPrefill({
    addWizardPrefillPage: page,
    expectedResult,
  }: AddWizardPrefillFixtures): Promise<void> {
    // Шаг 1: навести курсор на первую папку Cal ID.
    await page.hover(page.folderRow);
    await page.checkVisibility(page.addProfileButton, data.expected.addButton);
    await page.checkText(page.addProfileButton, data.addButtonText, data.expected.addButton);

    // Шаг 2: нажать кнопку "Add ECU Profile".
    await page.clickAddProfile();
    // Число активных шагов первым: при двух шагах проверка видимости упала бы на неоднозначности.
    await page.checkElementCount(
      page.activeWizardStep,
      data.activeStepCount,
      data.expected.wizardStep,
    );
    await page.checkVisibility(
      [page.activeWizardStep, page.activeStepTitle],
      data.expected.wizardStep,
    );
    await page.checkText(
      page.activeStepTitle,
      formatExactText(data.stepTitle),
      data.expected.wizardStep,
    );

    const { fields, applicableVehicles } = page.calIdValues;
    for (const label of data.fieldLabels)
      await page.checkText(
        page.getFieldValue(label),
        formatExactText(fields[label]),
        expectedResult,
      );
    // Сверка со столбцами таблицы: "Cal ID" и "Applicable Vehicles" ("Years Model Engine").
    await page.checkText(
      page.getFieldValue('Cal ID'),
      formatExactText(page.folder.calId),
      expectedResult,
    );
    await page.checkEqual(
      await page.readVehicleSummary(),
      applicableVehicles,
      'поля Years Model Engine визарда и столбец Applicable Vehicles',
      expectedResult,
    );
  }
}

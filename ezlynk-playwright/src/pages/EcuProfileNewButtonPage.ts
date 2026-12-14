import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_BUTTON as data } from '../testdata/ecuProfileNewButton.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type NewButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNewButtonFixtures.js').test>[2]
>[0];

/** Папка Cal ID кейса, записанная при подготовке: Cal ID, диапазон лет и описание машины. */
type RecordedFolder = { calId: string; years: [string, string]; description: string };

/**
 * Формирует регулярное выражение точного совпадения текста с произвольными пробелами.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные буквы рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`^\\s*${escaped}\\s*$`, flags);
}

/** Раздел "ECU Profiles": кнопка "+ New" и шаг выбора машины визарда создания ECU-профиля. */
export class EcuProfileNewButtonPage extends EcuProfileTabCountersPage {
  private recordedFolder?: RecordedFolder;

  /**
   * Возвращает папку Cal ID кейса, записанную при подготовке.
   * @returns Cal ID, диапазон лет и описание машины из "Applicable Vehicles".
   */
  get folder(): RecordedFolder {
    if (!this.recordedFolder)
      throw new Error('Папка Cal ID кейса не записана: подготовка не выполнена');
    return this.recordedFolder;
  }

  /**
   * Находит строку папки Cal ID кейса на текущей вкладке.
   * @returns Локатор строки таблицы.
   */
  get folderRow(): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid-name', { hasText: buildExactPattern(data.calId) }),
    });
  }

  /**
   * Находит кнопку "+ New" панели фильтров.
   * @returns Локатор кнопки создания ECU-профиля.
   */
  get newButton(): Locator {
    return this.page
      .locator('.filters-bar app-button-icon')
      .filter({ hasText: buildExactPattern(data.newButtonText) });
  }

  /**
   * Находит визард создания ECU-профиля.
   * @returns Локатор хоста визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит отображаемый шаг визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка (заглавные буквы рисует CSS).
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит отображаемые поля шага выбора машины.
   * @returns Локатор видимых пар "название — значение" формы шага.
   */
  get vehicleFields(): Locator {
    return this.wizardStep.locator('app-ecu-profile-data-editor app-pair:visible');
  }

  /**
   * Находит содержимое дропдаунов полей шага, в которых выбрано значение (нет класса placeholder).
   * @returns Локатор содержимого дропдаунов с выбранным значением.
   */
  get selectedValues(): Locator {
    return this.vehicleFields.locator('app-dropdown-match .content:not(.placeholder)');
  }

  /**
   * Находит значение поля "Cal ID" шага выбора машины.
   * @returns Локатор содержимого пары "Cal ID".
   */
  get calIdContent(): Locator {
    return this.wizardStep.locator('app-pair.calid-pair app-pair-content');
  }

  /**
   * Находит поле шага выбора машины по названию.
   * @param label Шаблон названия поля: Make, Year, Model, Engine или Transmission.
   * @returns Локатор пары "название — значение".
   */
  findVehicleField(label: RegExp): Locator {
    return this.vehicleFields.filter({
      has: this.page.locator('app-pair-key', { hasText: label }),
    });
  }

  /**
   * Находит отображаемое содержимое дропдауна поля: выбранное значение или подсказку.
   * @param label Шаблон названия поля.
   * @returns Локатор содержимого дропдауна.
   */
  findDropdownContent(label: RegExp): Locator {
    return this.findVehicleField(label).locator('app-dropdown-match .content');
  }

  /**
   * Находит пункты открытого дропдауна поля.
   * @param label Шаблон названия поля.
   * @returns Локатор пунктов дропдауна.
   */
  findDropdownItems(label: RegExp): Locator {
    return this.findVehicleField(label).locator('app-dropdown-item');
  }

  /**
   * Выбирает самую длинную модель дропдауна, с которой начинается описание машины.
   * @param items Пункты дропдауна "Model".
   * @param description Описание машины из "Applicable Vehicles" без диапазона лет.
   * @returns Название модели.
   */
  static findLongestModel(items: string[], description: string): string {
    const models = items.filter((item) => description.startsWith(`${item} `));
    if (!models.length)
      throw new Error(`Данные кейса: нет модели в начале "${description}": ${items.join('; ')}`);
    return models.reduce((longest, item) => (item.length > longest.length ? item : longest));
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)" раздела "ECU Profiles"
   * и запись "Cal ID" и "Applicable Vehicles" папки кейса.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    const total = await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    if (total === 0) throw new Error('Данные кейса: на вкладке PUBLIC нет папок Cal ID');
    this.recordedFolder =
      await test.step(`Запомнить папку Cal ID [calId=${data.calId}]`, async () => {
        if ((await this.folderRow.count()) === 0)
          throw new Error(`Данные кейса: на вкладке PUBLIC нет папки ${data.calId}`);
        const row = this.folderRow.first();
        const calId = (await row.locator('.calid-name').textContent())?.trim() ?? '';
        const cell = row.locator('.applicable-vehicles');
        const vehicles = ((await cell.textContent()) ?? '').replace(/\s+/g, ' ').trim();
        const match = data.applicableVehicles.exec(vehicles);
        const [, firstYear, lastYear, description] = match ?? [];
        if (!firstYear || !lastYear || !description)
          throw new Error(`Данные кейса: "Applicable Vehicles" не распознано: "${vehicles}"`);
        return { calId, years: [firstYear, lastYear], description };
      });
  }

  /**
   * Открывает дропдаун поля, выбирает пункт и проверяет, что поле показывает выбранное значение.
   * @param label Шаблон названия поля.
   * @param value Значение пункта либо функция выбора по списку пунктов дропдауна.
   * @returns Выбранное значение.
   */
  async selectVehicleItem(
    label: RegExp,
    value: string | ((items: string[]) => string),
  ): Promise<string> {
    const items = this.findDropdownItems(label);
    await this.click(this.findVehicleField(label).locator('app-dropdown-match'));
    await this.waitFor(items.first());
    const texts = await test.step(`Прочитать пункты дропдауна [поле=${label}]`, async () =>
      (await items.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim()));
    const chosen = typeof value === 'string' ? value : value(texts);
    if (!texts.includes(chosen))
      throw new Error(`Данные кейса: в поле ${label} нет "${chosen}": ${texts.join('; ')}`);
    await this.click(items.filter({ hasText: buildExactPattern(chosen) }).first());
    await this.checkText(this.findDropdownContent(label), buildExactPattern(chosen));
    return chosen;
  }

  /**
   * Нажимает "+ New" и дожидается списка Cal ID, из которого визард строит дропдауны:
   * проверки пустых полей идут после загрузки данных, а не до неё.
   */
  async openWizard(): Promise<void> {
    const calIdsLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === data.api.calIds.toLowerCase(),
      { timeout: data.loadTimeoutMs },
    );
    calIdsLoaded.catch(() => undefined);
    await this.click(this.newButton);
    await test.step(`Дождаться списка Cal ID визарда [путь=${data.api.calIds}]`, async () => {
      const response = await calIdsLoaded;
      if (!response.ok()) throw new Error(`Список Cal ID не загрузился: ${response.status()}`);
      await response.finished();
    });
    await this.waitFor(this.findVehicleField(data.fields.make));
  }

  /**
   * Выполняет Cleanup: закрывает визард создания профиля крестиком без создания профиля.
   */
  async closeWizard(): Promise<void> {
    const step = this.wizardStep.last();
    if (!(await step.isVisible())) return;
    await this.click(step.locator('app-modal-close-button'));
    await this.waitFor(this.wizard.locator('app-modal-wizard-step').first(), 'detached');
  }

  /**
   * Сценарий AA-900262-001: "+ New" открывает шаг "1. Choose applicable vehicles" с пустыми
   * полями; выбор машины папки F_SUPERDUTY_1112_67LCA заполняет поле "Cal ID".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewButtonCalIdAutofill({
    newButtonPage: page,
    expectedResult,
  }: NewButtonFixtures): Promise<void> {
    const { fields } = data;
    const folder = page.folder;

    // Шаг 1: нажать "+ New".
    await page.openWizard();
    await page.checkText(
      page.wizardStepTitle,
      buildExactPattern(data.vehiclesStepTitle, 'i'),
      data.expected.vehiclesStep,
    );
    // Стенд показывает поля по одному: на шаге 1 видно только пустое "Make".
    await page.checkClass(
      page.findDropdownContent(fields.make),
      data.placeholderClass,
      data.expected.emptyFields,
    );
    await page.checkText(
      page.findDropdownContent(fields.make),
      data.makePlaceholder,
      data.expected.emptyFields,
    );
    await page.checkElementCount(page.selectedValues, 0, data.expected.emptyFields);
    for (const label of [fields.year, fields.model, fields.engine, fields.transmission])
      await page.checkElementCount(page.findVehicleField(label), 0, data.expected.emptyFields);

    // Шаг 2: выбрать машину; каждое появившееся поле пустое (1.2).
    // На стенде годы одиночные (нет "2011-2012"): выбирается первый год записанного диапазона.
    test.info().annotations.push({
      type: 'deviation',
      description: `Поле "Year" без значения "${folder.years.join('-')}": выбран ${folder.years[0]}`,
    });
    await page.selectVehicleItem(fields.make, data.make);
    await page.checkClass(
      page.findDropdownContent(fields.year),
      data.placeholderClass,
      data.expected.emptyFields,
    );
    await page.selectVehicleItem(fields.year, folder.years[0]);
    await page.checkClass(
      page.findDropdownContent(fields.model),
      data.placeholderClass,
      data.expected.emptyFields,
    );
    const model = await page.selectVehicleItem(fields.model, (items) =>
      EcuProfileNewButtonPage.findLongestModel(items, folder.description),
    );
    await page.checkClass(
      page.findDropdownContent(fields.engine),
      data.placeholderClass,
      data.expected.emptyFields,
    );
    await page.selectVehicleItem(fields.engine, folder.description.slice(model.length).trim());
    await page.checkClass(
      page.findDropdownContent(fields.transmission),
      data.placeholderClass,
      data.expected.emptyFields,
    );
    // До выбора "Transmission" поля "Cal ID" нет: значение появляется автоматически после выбора.
    await page.checkElementCount(page.calIdContent, 0, expectedResult);
    await page.selectVehicleItem(fields.transmission, (items) => items[0] ?? '');
    await page.checkText(page.calIdContent, buildExactPattern(folder.calId), expectedResult);
  }
}

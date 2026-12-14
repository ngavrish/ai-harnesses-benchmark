import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_RATE_DESCRIPTION_READ_ONLY as data } from '../testdata/ecuProfileRateDescriptionReadOnly.js';
import { EcuProfileAddDetailsPage } from './EcuProfileAddDetailsPage.w8.js';

type RateDescriptionReadOnlyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionReadOnlyFixtures.w8.js').test>[2]
>[0];

/** Рейт-тег из ответа стенда, который получил визард. */
type RateRecord = { id: number; name: string; description: string | null };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Описания рейт-тегов в дропдауне "Choose rate tag" шага "5. Add details" (кейс AA-900418-001).
 * Визард доводится до шага 5 так же, как в AA-900415-001, только через UI: исходный ECM-профиль
 * находится по своей строке PUBLIC, рейт-теги берутся из ответа, который запросил сам визард.
 * Кейс ничего не создаёт, поэтому уборка только закрывает визард и удаляет скачанный файл.
 */
export class EcuProfileRateDescriptionReadOnlyPage extends EcuProfileAddDetailsPage {
  /** Последний ответ со списком рейт-тегов, полученный страницей до шага 5. */
  private ratesResponse: Response | undefined;

  /** Рейт-теги с описаниями из списка, который получил визард. */
  describedRates: Array<{ name: string; description: string }> = [];

  /**
   * Находит описание рейт-тега внутри пункта дропдауна или выбранного тега.
   * @param scope Пункт дропдауна или контрол поля.
   * @returns Локатор текста описания.
   */
  getDescriptionText(scope: Locator): Locator {
    return scope.locator('app-rate-label-description .truncated-text-inner');
  }

  /**
   * Находит пункты дропдауна, у которых отображается описание.
   * @returns Локатор пунктов с описанием.
   */
  get describedRateItems(): Locator {
    return this.rateItems.filter({ has: this.page.locator('app-rate-label-description') });
  }

  /**
   * Находит имя выбранного рейт-тега в контроле поля "Choose rate tag".
   * @returns Локатор имени выбранного тега.
   */
  get selectedRateName(): Locator {
    return this.rateDropdownControl.locator('app-rate-label-name');
  }

  /**
   * Находит элементы режима редактирования в поле "Choose rate tag".
   * @returns Локатор полей ввода внутри описаний рейт-тегов.
   */
  get descriptionEditors(): Locator {
    return this.rateDropdown.locator('app-rate-label-description').locator(data.editableSelector);
  }

  /**
   * Подписывается на ответы со списком рейт-тегов и запоминает последний успешный.
   */
  trackRatesResponses(): void {
    this.page.on('response', (response) => {
      if (new URL(response.url()).pathname === data.ratesPath && response.ok())
        this.ratesResponse = response;
    });
  }

  /**
   * Читает рейт-теги, которые получил визард, и оставляет теги с описаниями.
   */
  async readWizardRates(): Promise<void> {
    const response = this.ratesResponse;
    if (!response) throw new Error(`Визард не получил ответ ${data.ratesPath}`);
    const rates =
      await test.step(`Прочитать рейт-теги визарда [путь=${data.ratesPath}]`, async () =>
        (await response.json()) as RateRecord[]);
    this.describedRates = rates
      .filter((rate) => rate.description?.trim())
      .map((rate) => ({ name: rate.name, description: (rate.description ?? '').trim() }));
    if (!this.describedRates.length)
      throw new Error('Данные кейса: у рейт-тегов аккаунта нет описаний');
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, визард на шаге "5. Add details",
   * рейт-теги с описаниями из ответа, полученного визардом.
   */
  async prepareRateDescriptionCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    this.trackRatesResponses();
    await this.openPublicCalIdTable();
    await this.openDetailsStep();
    await this.readWizardRates();
  }

  /**
   * Прочитывает видимый текст элемента без пробелов по краям.
   * @param locator Элемент страницы.
   * @returns Текст элемента.
   */
  async readItemText(locator: Locator): Promise<string> {
    return test.step(`Прочитать текст элемента [локатор=${locator}]`, async () =>
      (await locator.innerText()).trim());
  }

  /**
   * Нажимает описание первого в дропдауне рейт-тега с описанием.
   * @returns Имя и текст описания нажатого рейт-тега до нажатия.
   */
  async clickFirstDescription(): Promise<{ name: string; description: string }> {
    const item = this.describedRateItems.first();
    const name = await this.readItemText(item.locator('app-rate-label-name'));
    const description = await this.readItemText(this.getDescriptionText(item));
    await this.click(item.locator('app-rate-label-description'));
    return { name, description };
  }

  /**
   * Прочитывает тег активного элемента страницы.
   * @returns Имя тега элемента в фокусе.
   */
  async readFocusedTag(): Promise<string> {
    return test.step(`Прочитать элемент в фокусе [поля_ввода=${data.editableTags.join('|')}]`, () =>
      this.page.evaluate(() => document.activeElement?.tagName ?? ''));
  }

  /**
   * Сценарий AA-900418-001: описания рейт-тегов видны в дропдауне и не редактируются по нажатию.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateDescriptionsReadOnly({
    rateDescriptionReadOnlyPage: page,
    expectedResult,
  }: RateDescriptionReadOnlyFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: контрол поля "Choose rate tag".
    await page.click(page.rateDropdownControl);
    await page.checkClass(page.rateItemsContainer, /\bopen\b/);

    // 1.1: у рейт-тегов с описаниями в дропдауне отображаются эти описания.
    await page.checkElementCount(
      page.describedRateItems,
      page.describedRates.length,
      expected.descriptionsShown,
    );
    for (const rate of page.describedRates)
      await page.checkText(
        page.getDescriptionText(page.getRateItem(rate.name)),
        formatExactText(rate.description),
        expected.descriptionsShown,
      );

    // Шаг 2: описание первого в дропдауне рейт-тега с описанием.
    const clicked = await page.clickFirstDescription();

    // 2.1: описание не переходит в режим редактирования и его текст не меняется.
    await page.checkElementCount(page.descriptionEditors, 0, expected.descriptionReadOnly);
    await page.checkEqual(
      data.editableTags.includes(await page.readFocusedTag()),
      false,
      'Фокус на поле ввода после нажатия описания',
      expected.descriptionReadOnly,
    );
    await page.checkText(
      page.selectedRateName,
      formatExactText(clicked.name),
      expected.descriptionReadOnly,
    );
    await page.checkText(
      page.getDescriptionText(page.rateDropdownControl),
      formatExactText(clicked.description),
      expectedResult,
    );
  }
}

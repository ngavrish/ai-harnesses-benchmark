import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_EDITABLE_COPY as copyData } from '../testdata/ecuProfileEditableCopy.js';
import { ECU_PROFILE_EDITABLE_COPY_RATE as data } from '../testdata/ecuProfileEditableCopyRate.js';
import { EcuProfileEditableCopyPage } from './EcuProfileEditableCopyPage.js';

type EditableCopyRateFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEditableCopyRateFixtures.js').test>[2]
>[0];

type ProfileBody = { rate?: { name?: string } | null };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor публичного профиля: меню имени профиля в шапке, окно "CREATE EDITABLE COPY" со списком
 * "RATE TAG" и список DRAFT папки Cal ID; подготовка и уборка кейса AA-900676-001.
 */
export class EcuProfileEditableCopyRatePage extends EcuProfileEditableCopyPage {
  /**
   * Возвращает имя копии кейса AA-900676-001 с меткой прогона.
   * @returns Имя копии.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки.
   */
  get profileMenuButton(): Locator {
    return this.editorPage.locator(data.profileMenu.toggle);
  }

  /**
   * Находит опцию "Create editable copy" меню профиля.
   * @returns Локатор пункта меню.
   */
  get createEditableCopyOption(): Locator {
    return this.editorPage
      .locator(data.profileMenu.items)
      .filter({ hasText: formatExactPattern(data.profileMenu.createEditableCopy) });
  }

  /**
   * Находит выбранное значение списка "RATE TAG" окна копии.
   * @returns Локатор поля выбранного значения.
   */
  get rateDropdownValue(): Locator {
    return this.copyModal.locator(data.rateDropdown.host).locator(data.rateDropdown.selected);
  }

  /**
   * Находит имя рейт-тега, выбранного в списке "RATE TAG".
   * @returns Локатор имени рейт-тега.
   */
  get selectedRateLabel(): Locator {
    return this.rateDropdownValue.locator(data.rateDropdown.label);
  }

  /**
   * Находит рейт-тег в строке копии кейса списка профилей.
   * @returns Локатор имени рейт-тега строки.
   */
  get copyRowRateLabel(): Locator {
    return this.copyRow.locator(data.rowRateLabel);
  }

  /**
   * Находит пункт списка "RATE TAG" по имени рейт-тега.
   * @param name Имя рейт-тега.
   * @returns Локатор пункта списка.
   */
  getRateOption(name: string): Locator {
    return this.copyModal
      .locator(data.rateDropdown.host)
      .locator(data.rateDropdown.item)
      .filter({
        has: this.editorPage.locator(data.rateDropdown.label, {
          hasText: formatExactPattern(name),
        }),
      });
  }

  /**
   * Нажимает кнопку с именем профиля в шапке ECU Editor и дожидается меню профиля.
   */
  async openProfileMenu(): Promise<void> {
    await this.click(this.profileMenuButton);
    await test.step(`Дождаться меню профиля [опция=${data.profileMenu.createEditableCopy}]`, () =>
      this.createEditableCopyOption.waitFor({ state: 'visible', timeout: copyData.apiTimeoutMs }));
  }

  /**
   * Выбирает опцию "Create editable copy" меню профиля и дожидается поля имени окна копии.
   */
  async selectCreateEditableCopy(): Promise<void> {
    await this.click(this.createEditableCopyOption);
    await test.step(`Дождаться окна копии [окно=${copyData.copyModal.host}]`, () =>
      this.copyNameField.waitFor({ state: 'visible', timeout: copyData.apiTimeoutMs }));
  }

  /**
   * Выбирает рейт-тег в списке "RATE TAG" окна копии.
   * @param name Имя рейт-тега.
   */
  async selectRateTag(name: string): Promise<void> {
    await this.click(this.rateDropdownValue);
    await this.click(this.getRateOption(name));
  }

  /**
   * Читает рейт-тег копии кейса, сохранённый стендом, через API в сессии техника.
   * @returns Имя рейт-тега копии.
   */
  async readCopyRate(): Promise<string | undefined> {
    const path = `${data.api.profile}${this.caseCopyId}`;
    const body = await test.step(`Прочитать профиль копии [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Профиль копии: HTTP ${response.status}`);
        return (await response.json()) as ProfileBody;
      }, path));
    return body.rate?.name ?? undefined;
  }

  /**
   * Сценарий AA-900676-001: через меню имени профиля в шапке ECU Editor создаётся редактируемая копия
   * с рейт-тегом "Rate B", и она отображается с этим рейт-тегом в списке профилей DRAFT.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkEditableCopyRateTag({
    editableCopyRatePage: page,
    expectedResult,
  }: EditableCopyRateFixtures): Promise<void> {
    const { copyName, rateTag, expected } = data;
    const ratePattern = formatExactPattern(rateTag);

    // Шаг 1: открыть public-профиль в ECU Editor; 1.1 — режим Read-only.
    await page.openProfileInEditor();
    // В контейнере есть скрытая до наведения надпись "MAKE EDITABLE": проверяется видимая надпись режима.
    await page.checkVisibility(
      page.readOnlyButton.getByText('READ-ONLY MODE', { exact: true }),
      expected.readOnly,
    );
    await page.checkElementCount(page.editStatus, 0, expected.readOnly);

    // Шаг 2: нажать кнопку с именем профиля в шапке; 2.1 — меню с опцией "Create editable copy".
    await page.openProfileMenu();
    await page.checkVisibility(page.createEditableCopyOption, expected.profileMenu);

    // Шаг 3: выбрать "Create editable copy"; 3.1 — окно "CREATE EDITABLE COPY".
    await page.selectCreateEditableCopy();
    await page.checkText(page.copyModalTitle, copyData.copyModal.title, expected.copyModal);

    // Шаг 4: заменить "PROFILE NAME" и выбрать "Rate B" в "RATE TAG"; 4.1 — выбран "Rate B".
    await page.fillCopyName(copyName);
    await page.selectRateTag(rateTag);
    await page.checkText(page.selectedRateLabel, ratePattern, expected.rateSelected);

    // Шаг 5: нажать "Create"; 5.1 — копия создана, сохранённый рейт-тег копии — "Rate B".
    const isCreated = await page.submitEditableCopy();
    await page.checkEqual(isCreated, true, 'создание копии принято стендом', expected.copyCreated);
    await page.checkEqual(
      await page.readCopyRate(),
      rateTag,
      'рейт-тег копии',
      expected.copyCreated,
    );

    // Шаг 6: открыть список профилей вкладки DRAFT; 6.1 — копия с рейт-тегом "Rate B" в списке.
    await page.openDraftList();
    await page.scrollToRow(page.copyRow);
    await page.checkText(
      page.copyRow.locator('.profile-name-link'),
      formatExactPattern(copyName),
      expected.copyListed,
    );
    await page.checkText(page.copyRowRateLabel, ratePattern, expectedResult);
  }
}

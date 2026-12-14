import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_RENAME_VALIDATION as data } from '../testdata/ecuProfileRenameValidation.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.w3.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type RenameValidationFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRenameValidationFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Окно "RENAME PROFILE" на вкладке INFO ECU-профиля: отклонение пустого и занятого имени
 * и подготовка кейса AA-900486-001 (второй свой public-профиль создаётся копией "AAT-REAL pub 5").
 */
export class EcuProfileRenameValidationPage extends EcuProfileReplacePage {
  private renamedProfileId: number | undefined;

  /**
   * Находит компонент окна "RENAME PROFILE" (сам хост имеет нулевой размер).
   * @returns Локатор компонента окна.
   */
  get renameModal(): Locator {
    return this.page.locator('app-rename-ecu-profile-modal');
  }

  /**
   * Находит заголовок окна "RENAME PROFILE".
   * @returns Локатор заголовка.
   */
  get renameModalTitle(): Locator {
    return this.renameModal.locator('app-modal-title .title');
  }

  /**
   * Находит поле "Name" окна.
   * @returns Локатор поля ввода.
   */
  get nameInput(): Locator {
    return this.renameModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит круглую иконку (!) ошибки поля "Name".
   * @returns Локатор иконки.
   */
  get nameErrorIcon(): Locator {
    return this.renameModal.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит тултип ошибки поля "Name".
   * @returns Локатор контейнера тултипа.
   */
  get nameErrorTip(): Locator {
    return this.renameModal.locator('app-field-error-handler app-tip-content');
  }

  /**
   * Находит открытый дропдаун меню 3dot профиля.
   * @returns Локатор дропдауна.
   */
  get profileMenuDropdown(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Возвращает фильтр запроса переименования профиля "AAT-REAL pub 5".
   * @returns HTTP-метод и путь PUT /api/ECUProfile/<id>/Name.
   */
  get renameRequest(): { method: string; pathname: string } {
    return {
      method: 'PUT',
      pathname: `${data.api.profile}${this.readRenamedProfileId()}${data.api.nameSuffix}`,
    };
  }

  /**
   * Находит кнопку окна "RENAME PROFILE" по тексту.
   * @param text Текст кнопки ("Save", "Cancel").
   * @returns Локатор кнопки.
   */
  getRenameButton(text: string): Locator {
    return this.getModalButton('app-rename-ecu-profile-modal', text);
  }

  /**
   * Возвращает id переименовываемого профиля, найденный подготовкой.
   * @returns Идентификатор "AAT-REAL pub 5".
   */
  readRenamedProfileId(): number {
    if (this.renamedProfileId === undefined)
      throw new Error(`Профиль ${data.renamedProfileName} не найден подготовкой`);
    return this.renamedProfileId;
  }

  /**
   * Проверяет сохранённое имя переименовываемого профиля в отдельной вкладке: крошки её вкладки INFO
   * показывают имя со стенда, а окно "RENAME PROFILE" в основной вкладке остаётся открытым.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkSavedProfileName(expectedResult: string): Promise<void> {
    const view = await this.page.context().newPage();
    try {
      const path = data.routes.buildPublicInfo(this.readRenamedProfileId());
      await test.step(`Открыть вкладку INFO профиля в новой вкладке [путь=${path}]`, () =>
        view.goto(new URL(path, this.page.url()).href, { timeout: data.loadTimeoutMs }));
      await this.waitFor(view.locator('app-ecu-profile-context-menu .dropdown-icon').first());
      await this.checkText(
        view.locator('app-breadcrumbs .breadcrumb-item-last'),
        formatExactText(data.renamedProfileName),
        expectedResult,
      );
    } finally {
      await view.close();
    }
  }

  /**
   * Проверяет, что окно открыто, а имя профиля не изменилось ни в крошках INFO, ни на стенде.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkNameUnchanged(expectedResult: string): Promise<void> {
    await this.checkText(this.renameModalTitle, data.modalTitle, expectedResult);
    await this.checkText(
      this.breadcrumbLast,
      formatExactText(data.renamedProfileName),
      expectedResult,
    );
    await this.checkSavedProfileName(expectedResult);
  }

  /**
   * Закрывает окно "RENAME PROFILE" кнопкой "Cancel" без сохранения; без открытого окна ничего не делает.
   */
  async closeRenameModal(): Promise<void> {
    if (!(await this.renameModalTitle.count())) return;
    await this.click(this.getRenameButton(data.buttons.cancel));
    await this.waitFor(this.renameModalTitle, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A и вкладка INFO "AAT-REAL pub 5" (засеянный профиль по id).
   */
  async prepareRenameValidationCase(): Promise<void> {
    await this.logIn();
    const renamed = findSeededProfile(data.renamedProfileName);
    if (!renamed) throw new Error(`Нет засеянного профиля "${data.renamedProfileName}"`);
    this.renamedProfileId = renamed.id;
    await this.openProfileInfo('public', renamed.id);
    await this.checkText(this.activeProfileTab, /^\s*info\s*$/i);
    await this.checkText(this.breadcrumbLast, formatExactText(data.renamedProfileName));
  }

  /**
   * Сценарий AA-900486-001: окно "RENAME PROFILE" не сохраняет пустое имя и имя второго профиля,
   * показывая иконку (!) с соответствующим тултипом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRenameValidation({
    renameValidationPage: page,
    expectedResult,
  }: RenameValidationFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.profileMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.getMenuItem(data.renameOption), data.expected.menu);

    // Шаг 2: опция "Rename".
    await page.click(page.getMenuItem(data.renameOption));
    await page.checkText(page.renameModalTitle, data.modalTitle, data.expected.modal);

    // Шаг 3: очистить поле "Name".
    await page.fill(page.nameInput, '');
    await page.checkValue(page.nameInput, data.emptyValue, data.expected.cleared);

    // Шаг 4: Save с пустым именем — запрос переименования не уходит.
    page.trackRequests(page.page, page.renameRequest);
    await page.click(page.getRenameButton(data.buttons.save));
    await page.checkVisibility(page.nameErrorIcon, data.expected.emptyRejected);
    await page.checkRequestCount(page.page, page.renameRequest, 0, data.expected.emptyRejected);
    await page.checkNameUnchanged(data.expected.emptyRejected);

    // Шаг 5: иконка (!).
    await page.click(page.nameErrorIcon);
    await page.checkClass(page.nameErrorTip, data.tipShownClass, data.expected.emptyTip);
    await page.checkVisibility(page.nameErrorTip, data.expected.emptyTip);
    await page.checkText(page.nameErrorTip, data.tips.empty, data.expected.emptyTip);

    // Шаг 6: имя второго профиля.
    await page.fill(page.nameInput, data.secondProfileName);
    await page.checkValue(
      page.nameInput,
      formatExactText(data.secondProfileName),
      data.expected.secondName,
    );

    // Шаг 7: Save с занятым именем — стенд отклоняет запрос.
    const { method, pathname } = page.renameRequest;
    const renamed = page.startApiWait(method, pathname);
    await page.click(page.getRenameButton(data.buttons.save));
    const response = await renamed();
    await page.checkEqual(response.ok(), false, 'переименование отклонено стендом');
    await page.checkVisibility(page.nameErrorIcon, data.expected.takenRejected);
    await page.checkNameUnchanged(data.expected.takenRejected);

    // Шаг 8: иконка (!). Окно закрывает Cleanup фикстуры.
    await page.click(page.nameErrorIcon);
    await page.checkClass(page.nameErrorTip, data.tipShownClass, expectedResult);
    await page.checkVisibility(page.nameErrorTip, expectedResult);
    await page.checkText(page.nameErrorTip, data.tips.taken, expectedResult);
  }
}

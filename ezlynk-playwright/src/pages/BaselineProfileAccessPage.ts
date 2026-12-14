import type { Browser, Locator, Page } from '@playwright/test';
import { BASELINE_PROFILE_ACCESS as data } from '../testdata/baselineProfileAccess.js';
import { BaselineProfileBreadcrumbsPage } from './BaselineProfileBreadcrumbsPage.js';

type BaselineProfileAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileAccessFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: разделы "ACCESS SETTINGS" и "PUBLIC DESCRIPTION". */
export class BaselineProfileAccessPage extends BaselineProfileBreadcrumbsPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора и именем профиля прогона.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного контекста техника A.
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.profileName);
  }

  /**
   * Находит раздел страницы профиля по заголовку.
   * @param title Заголовок раздела.
   * @returns Локатор раздела.
   */
  getSection(title: RegExp): Locator {
    return this.page
      .locator('app-panel')
      .filter({ has: this.page.locator('app-panel-header .title', { hasText: title }) });
  }

  /**
   * Находит значение раздела "ACCESS SETTINGS".
   * @returns Локатор текста доступа.
   */
  get accessValue(): Locator {
    return this.getSection(data.sections.access).locator('app-panel-body > span');
  }

  /**
   * Находит 3dot раздела "ACCESS SETTINGS".
   * @returns Локатор иконки меню.
   */
  get accessMenuIcon(): Locator {
    return this.getSection(data.sections.access).locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "Change access settings" открытого дропдауна.
   * @returns Локатор опции.
   */
  get changeAccessOption(): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: data.changeAccessOption });
  }

  /**
   * Находит окно "Choose access settings".
   * @returns Локатор окна.
   */
  get accessModal(): Locator {
    return this.page.locator('app-change-access-settings-modal');
  }

  /**
   * Находит радиокнопку PRIVATE окна доступа.
   * @returns Локатор подписи радиокнопки.
   */
  get privateRadio(): Locator {
    return this.accessModal
      .locator('app-radio')
      .filter({ has: this.page.locator('.text', { hasText: data.privateOption }) })
      .locator('label');
  }

  /**
   * Находит поле списка техников окна доступа.
   * @returns Локатор поля ввода адресов.
   */
  get techEmailsInput(): Locator {
    return this.accessModal.locator('.isPrivate-emails .tagify__input');
  }

  /**
   * Находит адрес в списке техников окна доступа.
   * @param email Адрес техника.
   * @returns Локатор тега адреса.
   */
  getTechEmailTag(email: string): Locator {
    return this.accessModal.locator('.isPrivate-emails tag.tagify__tag', { hasText: email });
  }

  /**
   * Находит кнопку "Save" окна доступа.
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.accessModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: /^\s*Save\s*$/ });
  }

  /**
   * Находит поле "PUBLIC DESCRIPTION".
   * @returns Локатор компонента описания.
   */
  get descriptionField(): Locator {
    return this.getSection(data.sections.description).locator('app-textarea');
  }

  /**
   * Находит значок карандаша раздела "PUBLIC DESCRIPTION".
   * @returns Локатор значка.
   */
  get descriptionEditIcon(): Locator {
    return this.descriptionField.locator('.textarea__content__controls');
  }

  /**
   * Находит поле ввода описания.
   * @returns Локатор textarea.
   */
  get descriptionInput(): Locator {
    return this.descriptionField.locator('textarea');
  }

  /**
   * Находит значок галочки раздела "PUBLIC DESCRIPTION".
   * @returns Локатор значка.
   */
  get descriptionSaveIcon(): Locator {
    return this.descriptionField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Находит показанный текст описания.
   * @returns Локатор текста описания.
   */
  get descriptionText(): Locator {
    return this.descriptionField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Выполняет Preconditions: профиль кейса создан мастером и открыт, доступ — для всех техников.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.checkText(this.accessValue, data.initialAccess);
  }

  /**
   * Сценарий AA-901179-001: изменение доступа и публичного описания Baseline-профиля.
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkAccessAndDescriptionSaved({
    baselineProfileAccessPage: page,
    expectedResult,
  }: BaselineProfileAccessFixtures): Promise<void> {
    // Шаг 1: 3dot раздела "ACCESS SETTINGS".
    await page.click(page.accessMenuIcon);
    await page.checkVisibility(page.changeAccessOption, data.expected.dropdown);
    // Шаг 2: "Change access settings".
    await page.click(page.changeAccessOption);
    await page.checkText(page.accessModal.locator('app-modal-title .title'), data.modalTitle);
    // Шаг 3: PRIVATE и список техников, которым доступен профиль (обязательный).
    await page.click(page.privateRadio);
    await page.fill(page.techEmailsInput, data.techEmail, { sensitive: true });
    await page.press(page.techEmailsInput, 'Enter');
    await page.checkElementCount(page.getTechEmailTag(data.techEmail), 1);
    // Шаг 4: Save — без перезагрузки страницы.
    await page.click(page.saveButton);
    await page.waitFor(page.accessModal, 'detached');
    await page.checkText(page.accessValue, `Available to: ${data.techEmail}`, data.expected.access);
    // Шаги 5–7: карандаш, описание, галочка.
    await page.click(page.descriptionEditIcon);
    await page.fill(page.descriptionInput, data.description);
    await page.click(page.descriptionSaveIcon);
    await page.checkText(page.descriptionText, data.description, expectedResult);
  }
}

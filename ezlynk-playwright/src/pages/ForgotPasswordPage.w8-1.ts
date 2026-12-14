import { WebPageObject } from './WebPageObject.w8-1.js';
import type { Page } from '@playwright/test';
import type { UiConfig } from '../config/ui.js';
import { WEB_AUTH as data } from '../testdata/webAuth.js';

type WebAuthFixtures = Parameters<
  Parameters<typeof import('../testdata/webAuthFixtures.w8-1.js').test>[2]
>[0];

export class ForgotPasswordPage extends WebPageObject {
  /**
   * Связывает форму восстановления пароля с браузерной страницей и вариантом раскладки.
   *
   * @param page Браузерная страница восстановления пароля.
   * @param layout Настроенный вариант раскладки формы восстановления.
   */
  constructor(
    readonly page: Page,
    readonly layout: UiConfig['recoveryLayout'],
  ) {
    super();
  }

  /**
   * Находит вкладку или кнопку переключения на восстановление по электронной почте.
   *
   * @returns Локатор вкладки либо кнопки Email.
   */
  get emailTabOrButton() {
    return this.page
      .getByRole('tab', { name: /^email$/i })
      .or(this.page.getByRole('button', { name: /^email$/i }));
  }

  /**
   * Находит вкладку или кнопку переключения на восстановление по номеру телефона.
   *
   * @returns Локатор вкладки либо кнопки Phone.
   */
  get phoneTabOrButton() {
    return this.page
      .getByRole('tab', { name: /^phone$/i })
      .or(this.page.getByRole('button', { name: /^phone$/i }));
  }

  /**
   * Находит не скрытое поле ввода внутри формы восстановления.
   *
   * @returns Локатор поля электронной почты или телефона текущей формы.
   */
  get recoveryInput() {
    return this.page.locator('form input:not([type="hidden"])');
  }

  /**
   * Находит кнопку отправки формы по тексту Send без окружающих пробелов.
   *
   * @returns Локатор кнопки Send.
   */
  get sendButton() {
    return this.page.locator('form app-button').filter({ hasText: /^\s*Send\s*$/ });
  }

  /**
   * Находит список выбора страны по роли combobox.
   *
   * @returns Локатор списка стран.
   */
  get countryCombobox() {
    return this.page.getByRole('combobox');
  }

  /**
   * Находит выбранный вариант в списке стран.
   *
   * @returns Локатор текущего выбранного варианта страны.
   */
  get selectedCountryOption() {
    return this.countryCombobox.locator('option:checked');
  }

  /**
   * Находит ссылку возврата ко входу по роли и тексту Back to Log In.
   *
   * @returns Локатор ссылки возврата на страницу входа.
   */
  get backToLogInLink() {
    return this.page.getByRole('link', { name: 'Back to Log In' });
  }

  /**
   * Находит компонент обработки ошибок формы восстановления.
   *
   * @returns Локатор компонента app-field-error-handler.
   */
  get errorHandler() {
    return this.page.locator('app-field-error-handler');
  }

  /**
   * Проверяет доступность обоих способов восстановления пароля.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRecoveryMethods({ expectedResult, recovery }: WebAuthFixtures): Promise<void> {
    await recovery.checkVisibility(recovery.emailTabOrButton);
    await recovery.checkVisibility(recovery.phoneTabOrButton, expectedResult);
  }

  /**
   * Выбирает восстановление по электронной почте и проверяет подсказку поля адреса.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmailRecoveryPlaceholder({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    if (recovery.layout === 'tabs') await recovery.click(recovery.emailTabOrButton);
    await recovery.checkAttribute(
      recovery.recoveryInput,
      'placeholder',
      data.emailPlaceholder,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет некорректный адрес электронной почты и проверяет ошибку восстановления.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkInvalidRecoveryEmail({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    if (recovery.layout === 'tabs') await recovery.click(recovery.emailTabOrButton);
    await recovery.fill(recovery.recoveryInput, data.invalidEmail);
    await recovery.click(recovery.sendButton);
    await recovery.checkTextContains(
      recovery.errorHandler,
      data.invalidEmailMessage,
      expectedResult,
    );
  }

  /**
   * Открывает восстановление по телефону и проверяет страну, префикс и маску по умолчанию.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkDefaultRecoveryCountry({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    await recovery.checkVisibility(recovery.phoneTabOrButton);
    await recovery.click(recovery.phoneTabOrButton);
    await recovery.checkText(recovery.selectedCountryOption, data.usa.name);
    await recovery.checkValue(recovery.recoveryInput, data.usa.prefix);
    await recovery.checkAttribute(
      recovery.recoveryInput,
      'placeholder',
      data.usa.mask,
      undefined,
      expectedResult,
    );
  }

  /**
   * Меняет страну восстановления на Великобританию и проверяет обновлённый формат телефона.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRecoveryCountryChange({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    await recovery.checkVisibility(recovery.phoneTabOrButton);
    await recovery.click(recovery.phoneTabOrButton);
    await recovery.checkAttribute(recovery.recoveryInput, 'placeholder', data.nonEmptyMask);
    const originalMask = await recovery.getAttribute(recovery.recoveryInput, 'placeholder', {
      required: true,
    });
    await recovery.selectOption(recovery.countryCombobox, { label: data.uk.name });
    await recovery.checkAttribute(recovery.recoveryInput, 'placeholder', originalMask, {
      not: true,
    });
    await recovery.checkText(recovery.selectedCountryOption, data.uk.name);
    await recovery.checkValue(recovery.recoveryInput, data.uk.prefix);
    await recovery.checkAttribute(
      recovery.recoveryInput,
      'placeholder',
      data.uk.mask,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет некорректный телефон и проверяет ошибку формата номера.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkInvalidRecoveryPhone({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    await recovery.checkVisibility(recovery.phoneTabOrButton);
    await recovery.click(recovery.phoneTabOrButton);
    await recovery.fill(recovery.recoveryInput, data.invalidPhone);
    await recovery.click(recovery.sendButton);
    await recovery.checkTextContains(
      recovery.errorHandler,
      data.invalidPhoneMessage,
      expectedResult,
    );
  }

  /**
   * Проверяет удаление букв и ограничение длины телефона США на четырёх наборах входных данных.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPhoneInputCharacters({
    expectedResult,
    recovery,
  }: WebAuthFixtures): Promise<void> {
    await recovery.click(recovery.phoneTabOrButton);
    await recovery.checkText(recovery.selectedCountryOption, data.usa.name);
    await recovery.fill(recovery.recoveryInput, data.phoneInput.letters);
    await recovery.checkValue(recovery.recoveryInput, data.phoneInput.emptyUsa);
    await recovery.fill(recovery.recoveryInput, data.phoneInput.mixed);
    await recovery.checkValue(recovery.recoveryInput, data.phoneInput.fullUsa);
    await recovery.fill(recovery.recoveryInput, data.phoneInput.atLimit);
    await recovery.checkValue(recovery.recoveryInput, data.phoneInput.fullUsa);
    await recovery.fill(recovery.recoveryInput, data.phoneInput.overLimit);
    await recovery.checkValue(recovery.recoveryInput, data.phoneInput.fullUsa, expectedResult);
  }
}

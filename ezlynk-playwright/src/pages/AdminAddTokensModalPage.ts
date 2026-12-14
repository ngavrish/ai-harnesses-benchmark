import { test, type Locator } from '@playwright/test';
import { ADMIN_ADD_TOKENS_MODAL as data } from '../testdata/adminAddTokensModal.js';
import { AdminViewBalanceHistoryPage } from './AdminViewBalanceHistoryPage.js';

type AdminAddTokensModalFixtures = Parameters<
  Parameters<typeof import('../testdata/adminAddTokensModalFixtures.js').test>[2]
>[0];

/** Содержимое окна "ADD TOKENS", прочитанное со страницы. */
export type AddTokensWindowView = {
  title: string;
  technicianEmailShown: boolean;
  currentBalance: boolean;
  tokensToAddField: boolean;
  tokensToAddHint: boolean;
  totalBalance: boolean;
  buttons: string[];
};

/**
 * Администратор AA в результатах глобального поиска техника "Test Only Tech 1" (AA-901152-001):
 * кнопка "Add tokens" раздела "Technician" и окно "ADD TOKENS".
 */
export class AdminAddTokensModalPage extends AdminViewBalanceHistoryPage {
  /**
   * Находит заголовок окна "ADD TOKENS".
   * @returns Локатор заголовка.
   */
  get addTokensTitle(): Locator {
    return this.addTokensModal.getByText(new RegExp(`^\\s*${data.texts.title}\\s*$`, 'i')).first();
  }

  /**
   * Находит значение "Total balance" окна "ADD TOKENS".
   * @returns Локатор значения.
   */
  get totalBalanceValue(): Locator {
    return this.findPairValue(this.addTokensModal, data.texts.totalBalance);
  }

  /**
   * Находит кнопку окна "ADD TOKENS" по тексту.
   * @param name Текст кнопки.
   * @returns Локатор кнопки.
   */
  findModalButton(name: string): Locator {
    return this.addTokensModal.getByText(name, { exact: true });
  }

  /**
   * Проверяет, что локатор виден, и возвращает признак видимости для чтения окна.
   * @param locator Проверяемый элемент окна.
   * @returns Признак видимости.
   */
  async readVisibility(locator: Locator): Promise<boolean> {
    return locator.first().isVisible();
  }

  /**
   * Шаг 1: нажимает "Add tokens" в разделе "Technician" и дожидается окна "ADD TOKENS".
   */
  async openAddTokensWindow(): Promise<void> {
    await this.click(this.addTokensButton);
    await this.waitFor(this.tokensToAddInput);
    await this.waitFor(this.currentBalanceValue);
  }

  /**
   * Читает окно "ADD TOKENS": заголовок, Email техника, балансы, поле "Tokens to add" с подсказкой
   * и кнопки.
   * @returns Содержимое окна.
   */
  async readAddTokensWindow(): Promise<AddTokensWindowView> {
    return test.step(`Прочитать окно "ADD TOKENS" [локатор=${this.addTokensModal}]`, async () => {
      const integer = /^\s*-?\d+\s*$/;
      const hintText = this.addTokensModal.getByText(data.texts.hint, { exact: true });
      const hintPlaceholder = await this.tokensToAddInput.getAttribute('placeholder');
      const buttons: string[] = [];
      for (const name of [data.texts.cancel, data.texts.submit]) {
        if (await this.readVisibility(this.findModalButton(name))) buttons.push(name);
      }
      return {
        title: (await this.readVisibility(this.addTokensTitle))
          ? (await this.addTokensTitle.innerText()).trim()
          : '',
        technicianEmailShown: await this.readVisibility(
          this.addTokensModal.getByText(this.technicianEmail, { exact: true }),
        ),
        currentBalance:
          (await this.readVisibility(this.currentBalanceValue)) &&
          integer.test(await this.currentBalanceValue.innerText()),
        tokensToAddField:
          (await this.tokensToAddInput.isVisible()) &&
          (await this.readVisibility(
            this.addTokensModal.getByText(data.texts.tokensToAdd, { exact: true }),
          )),
        tokensToAddHint:
          (await this.readVisibility(hintText)) || hintPlaceholder?.trim() === data.texts.hint,
        totalBalance:
          (await this.readVisibility(this.totalBalanceValue)) &&
          integer.test(await this.totalBalanceValue.innerText()),
        buttons,
      };
    });
  }

  /** Cleanup: закрывает окно "ADD TOKENS" кнопкой "Cancel" без сохранения. */
  override async cleanCase(): Promise<void> {
    if (!(await this.addTokensModal.isVisible())) return;
    await this.click(this.findModalButton(data.texts.cancel));
    await this.waitFor(this.addTokensModal, 'detached');
  }

  /**
   * Сценарий AA-901152-001: "Add tokens" открывает окно "ADD TOKENS" с Email техника,
   * "Current balance", полем "Tokens to add" с подсказкой, "Total balance", "Cancel" и "Submit".
   * @param fixtures Подготовленный раздел "Technician" и текст ожидаемого результата 1.1.
   */
  static async checkAddTokensWindowOpened({
    adminAddTokensModalPage: admin,
    expectedResult,
  }: AdminAddTokensModalFixtures): Promise<void> {
    // Шаг 1: нажать "Add tokens".
    await admin.openAddTokensWindow();
    const view = await admin.readAddTokensWindow();
    // 1.1: окно "ADD TOKENS" со всеми элементами.
    await admin.checkDeepEqual(
      view,
      data.expectedView,
      '1.1 Открывается окно "ADD TOKENS" с Email техника, "Current balance", полем "Tokens to add" ' +
        '(подсказка "To remove tokens, enter negative values"), "Total balance", "Cancel" и "Submit"',
      expectedResult,
    );
  }
}

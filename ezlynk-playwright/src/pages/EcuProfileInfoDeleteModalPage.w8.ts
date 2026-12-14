import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.w8-1.js';
import { ECU_PROFILE_INFO_DELETE_MODAL as data } from '../testdata/ecuProfileInfoDeleteModal.w8.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type InfoDeleteModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileInfoDeleteModalFixtures.w8.js').test>[2]
>[0];

/** Префикс test-id строки профиля в списке папки Cal ID; за ним идёт id профиля. */
const PROFILE_ROW_TEST_ID = 'ecu_profile_id_';

/**
 * Раздел "ECU Profiles": опция "Delete" меню 3dot вкладки "INFO" public-профиля "AAT-REAL pub 5"
 * папки Cal ID F_SUPERDUTY_1112_67LCA открывает окно подтверждения "DELETE 1 ITEM"; удаление не подтверждается.
 */
export class EcuProfileInfoDeleteModalPage extends EcuProfileCanCommandBasePage {
  private caseProfileId: number | undefined;

  /**
   * Находит кнопку с иконкой 3dot в панели действий вкладки "INFO".
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит дропдаун меню 3dot в панели действий вкладки "INFO".
   * @returns Локатор контейнера дропдауна.
   */
  get infoDropdown(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-container',
    );
  }

  /**
   * Находит опцию "Delete" в дропдауне вкладки "INFO".
   * @returns Локатор пункта меню.
   */
  get deleteOption(): Locator {
    return this.infoDropdown
      .locator('app-context-menu-item')
      .filter({ hasText: new RegExp(`^\\s*${data.deleteOption}\\s*$`) });
  }

  /**
   * Находит модальное окно удаления элементов ECU-профилей.
   * @returns Локатор компонента окна.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-ecu-item-modal');
  }

  /**
   * Находит заголовок модального окна удаления.
   * @returns Локатор заголовка окна.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" модального окна удаления.
   * @returns Локатор кнопки подтверждения удаления.
   */
  get deleteModalButton(): Locator {
    return this.getModalButton('app-delete-ecu-item-modal', data.deleteButton);
  }

  /**
   * Находит кнопку "Cancel" модального окна удаления.
   * @returns Локатор кнопки отмены.
   */
  get cancelModalButton(): Locator {
    return this.getModalButton('app-delete-ecu-item-modal', data.cancelButton);
  }

  /**
   * Находит строку профиля кейса в списке PUBLIC корня Cal ID. В корне бывает и папка с тем же
   * именем, поэтому учитываются только строки профилей (test-id "ecu_profile_id_…").
   * @returns Локатор строки профиля.
   */
  get caseProfileRow(): Locator {
    return this.getProfileRow(data.profileName).and(
      this.page.locator(`app-table-body-row[test-id^="${PROFILE_ROW_TEST_ID}"]`),
    );
  }

  /**
   * Формирует маршрут вкладки "INFO" профиля кейса по id из test-id его строки в списке.
   * @returns Путь вкладки "INFO".
   */
  get infoRoute(): string {
    if (this.caseProfileId === undefined)
      throw new Error(`Профиль ${data.profileName} не найден в папке ${data.calId}`);
    return `${data.routes.publicFolder}/profile/${this.caseProfileId}/info`;
  }

  /**
   * Находит строку "AAT-REAL pub 5" в PUBLIC корня Cal ID прокруткой списка (сортировка по имени по
   * убыванию) и запоминает id профиля из test-id единственной такой строки на экране.
   */
  async readCaseProfileId(): Promise<void> {
    await this.openFolderAtRow('public', this.caseProfileRow);
    await test.step(`Прочитать id профиля кейса из строки списка [профиль=${data.profileName}]`, async () => {
      const count = await this.caseProfileRow.count();
      if (count !== 1)
        throw new Error(
          `Данные кейса: строк "${data.profileName}" в PUBLIC ${data.calId}: ${count}`,
        );
      const testId = (await this.caseProfileRow.getAttribute('test-id')) ?? '';
      const id = Number(testId.slice(PROFILE_ROW_TEST_ID.length));
      if (!testId.startsWith(PROFILE_ROW_TEST_ID) || !Number.isInteger(id) || id <= 0)
        throw new Error(`Строка "${data.profileName}": неожиданный test-id "${testId}"`);
      this.caseProfileId = id;
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск "AAT-REAL pub 5" в корне Cal ID вкладки PUBLIC и
   * открытие его вкладки "INFO".
   */
  async prepareInfoDeleteCase(): Promise<void> {
    await this.logIn();
    await this.readCaseProfileId();
    const route = this.infoRoute;
    await this.openRoute(route);
    await this.checkUrl(this.page, new RegExp(`${route}(?:[?#].*)?$`));
    await test.step(`Дождаться кнопки 3dot вкладки INFO [локатор=${this.infoMenuButton}]`, async () => {
      await this.infoMenuButton.waitFor({ state: 'visible', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Cleanup: закрывает окно удаления кнопкой "Cancel" без подтверждения, если оно открыто.
   */
  async closeDeleteModal(): Promise<void> {
    if (!(await this.cancelModalButton.isVisible())) return;
    await this.click(this.cancelModalButton);
    await this.waitFor(this.deleteModal, 'detached');
  }

  /**
   * Проверяет, что открыт дропдаун вкладки "INFO" и в нём отображается опция "Delete".
   * @param expectedResult Пункт 1.1 Expected results кейса.
   */
  checkDeleteOption(expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${this.infoDropdown}, опция=${data.deleteOption}]`,
      async () => {
        await expect(this.infoDropdown, 'Дропдаун меню 3dot вкладки INFO').toBeVisible();
        await expect(this.deleteOption, `Опция "${data.deleteOption}" в дропдауне`).toBeVisible();
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что открыто окно с видимым заголовком "DELETE 1 ITEM" и кнопкой "Delete".
   * @param expectedResult Пункт 2.1 Expected results кейса.
   */
  checkDeleteModal(expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить окно удаления [заголовок=${data.modalTitle}, кнопка=${data.deleteButton}]`,
      async () => {
        // В DOM заголовок "DELETE 1 item", на экране — в верхнем регистре (CSS): проверяется видимый текст.
        await expect(this.deleteModalTitle, 'Заголовок окна удаления').toHaveText(data.modalTitle, {
          useInnerText: true,
        });
        await expect(this.deleteModalButton, `Кнопка "${data.deleteButton}" окна`).toBeVisible();
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900540-001: на вкладке "INFO" "AAT-REAL pub 5" кнопка 3dot открывает дропдаун с опцией
   * "Delete" (1.1); опция открывает окно "DELETE 1 ITEM" с кнопкой "Delete" (2.1). Окно закрывает Cleanup.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeleteConfirmation({
    infoDeleteModalPage: page,
    expectedResult,
  }: InfoDeleteModalFixtures): Promise<void> {
    // Шаг 1: нажать кнопку с иконкой 3dot.
    await page.click(page.infoMenuButton);
    await page.checkDeleteOption(data.expected.dropdown);

    // Шаг 2: выбрать опцию "Delete".
    await page.click(page.deleteOption);
    await page.checkDeleteModal(expectedResult);
  }
}

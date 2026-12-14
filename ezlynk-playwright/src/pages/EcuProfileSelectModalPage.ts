import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SELECT_MODAL as data } from '../testdata/ecuProfileSelectModal.js';
import { EcuProfileOpenMenuPage } from './EcuProfileOpenMenuPage.js';

type SelectModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSelectModalFixtures.js').test>[2]
>[0];

/** Положение и размер элемента вместе с размером окна браузера, округлённые до пикселя. */
type ModalPlacement = {
  box: { x: number; y: number; width: number; height: number };
  viewport: { width: number; height: number };
  /** Элемент в центре видимой области принадлежит окну (окно лежит поверх редактора). */
  coversEditor: boolean;
};

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Пустой ECU Editor: пункт "Select ECU Profile" и полноэкранное окно "Select an ECU Profile". */
export class EcuProfileSelectModalPage extends EcuProfileOpenMenuPage {
  /**
   * Находит пункт "Select ECU Profile" открытого дропдауна "Open ECU Profile".
   * @returns Локатор подписи пункта.
   */
  get selectProfileOption(): Locator {
    return this.menuOptionTitles.filter({ hasText: formatExactText(data.optionName) });
  }

  /**
   * Находит хост окна выбора профиля (прямой потомок body; закрытое окно удаляется из DOM).
   * @returns Локатор хоста модального окна.
   */
  get selectModalHost(): Locator {
    return this.page.locator('body > app-ecu-profile-select-modal');
  }

  /**
   * Находит видимую панель окна выбора профиля (содержимое внутри обёртки app-modal-responsive):
   * её рамка сравнивается с окном браузера, класс раскладки в локатор не входит.
   * @returns Локатор панели модального окна.
   */
  get selectModalBox(): Locator {
    return this.selectModalHost.locator('app-modal-responsive .modal-adaptive-content-holder');
  }

  /**
   * Находит видимый глобальный спиннер загрузки (на странице их несколько, скрытые не учитываются).
   * @returns Локатор первого видимого спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит заголовок окна выбора профиля.
   * @returns Локатор текста заголовка.
   */
  get selectModalTitle(): Locator {
    return this.selectModalHost.locator('app-modal-title .title');
  }

  /**
   * Находит крестик закрытия окна выбора профиля.
   * @returns Локатор кнопки закрытия.
   */
  get selectModalCloseButton(): Locator {
    return this.selectModalHost.locator('app-modal-close-button');
  }

  /**
   * Выполняет Preconditions: вход техником A, пустой ECU Editor и открытый дропдаун
   * "Open ECU Profile" с пунктом "Select ECU Profile"; окна выбора профиля ещё нет.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openMenu();
    await this.waitFor(this.menuDropdown);
    await this.waitFor(this.selectProfileOption);
    // Окна до шага 1 нет: иначе проверка 1.1 не доказывала бы, что его открыл клик.
    await this.waitFor(this.selectModalHost, 'detached');
  }

  /**
   * Выбирает пункт "Select ECU Profile" открытого дропдауна.
   * Отсутствие окна не бросает ошибку здесь: его фиксирует проверка 1.1.
   */
  async selectProfileFromMenu(): Promise<void> {
    await this.click(this.selectProfileOption);
  }

  /**
   * Читает положение рамки окна выбора профиля и размер окна браузера после завершения
   * анимаций открытия окна.
   * @returns Округлённые до пикселя рамка окна и размер окна браузера.
   */
  async readModalPlacement(): Promise<ModalPlacement> {
    return test.step(`Прочитать положение окна [локатор=${this.selectModalBox}]`, async () => {
      await this.selectModalBox.waitFor({ timeout: data.loadTimeoutMs });
      // Глобальный спиннер загрузки списка профилей лежит поверх всего окна, пока список грузится.
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs });
      // Рамка читается после конечных анимаций открытия (бесконечные — спиннеры загрузки списка).
      await this.selectModalHost.evaluate((host) =>
        Promise.all(
          host
            .getAnimations({ subtree: true })
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
            // Отменённая анимация отклоняет finished — это тоже её конец.
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      );
      return this.selectModalBox.evaluate((box) => {
        const rect = box.getBoundingClientRect();
        // Видимая область без полос прокрутки.
        const { clientWidth: width, clientHeight: height } = document.documentElement;
        const topElement = document.elementFromPoint(width / 2, height / 2);
        return {
          box: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          viewport: { width, height },
          coversEditor: box.contains(topElement),
        };
      });
    });
  }

  /**
   * Выполняет Cleanup: закрывает окно выбора профиля крестиком без открытия профиля;
   * если окно не открылось, закрывает дропдаун "Open ECU Profile".
   */
  async closeSelectModal(): Promise<void> {
    if ((await this.selectModalHost.count()) === 0) {
      await this.closeMenu();
      return;
    }
    // Спиннер загрузки списка перехватывает клик по крестику.
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.selectModalCloseButton);
    await test.step(`Дождаться закрытия окна [локатор=${this.selectModalHost}]`, () =>
      this.selectModalHost.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
    // Профиль не открыт: редактор снова пустой.
    await this.waitFor(this.editorPlaceholder);
  }

  /**
   * Сценарий AA-900266-001: пункт "Select ECU Profile" открывает полноэкранное
   * модальное окно "Select an ECU Profile" (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSelectProfileModal({
    selectModalPage: page,
    expectedResult,
  }: SelectModalFixtures): Promise<void> {
    // Шаг 1: выбрать опцию "Select ECU Profile".
    await page.selectProfileFromMenu();
    await page.checkVisibility([page.selectModalBox, page.selectModalTitle], expectedResult);
    await page.checkText(page.selectModalTitle, formatExactText(data.modalTitle), expectedResult);
    const placement = await page.readModalPlacement();
    // Модальность: в центре экрана поверх редактора лежит окно выбора профиля.
    await page.checkEqual(
      placement.coversEditor,
      true,
      'окно "Select an ECU Profile" перекрывает редактор',
      expectedResult,
    );
    // Полноэкранность: рамка окна начинается в левом верхнем углу и совпадает с окном браузера.
    await page.checkDeepEqual(
      placement.box,
      { x: 0, y: 0, ...placement.viewport },
      'рамка окна "Select an ECU Profile" совпадает с окном браузера',
      expectedResult,
    );
  }
}

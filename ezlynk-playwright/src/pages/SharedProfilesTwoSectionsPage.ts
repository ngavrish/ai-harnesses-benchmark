import type { Locator } from '@playwright/test';
import { SHARED_PROFILES_TWO_SECTIONS as data } from '../testdata/sharedProfilesTwoSections.js';
import { SharedCalIdProfilesLinkPage } from './SharedCalIdProfilesLinkPage.js';

type SharedProfilesTwoSectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedProfilesTwoSectionsFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует шаблон заголовка части окна: название и необязательный счётчик профилей в скобках.
 * @param title Название части окна.
 * @returns Регулярное выражение без учёта регистра (верхний регистр задаёт CSS).
 */
function buildSectionTitle(title: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(title)}(\\s*\\(\\d+\\))?\\s*$`, 'i');
}

/**
 * Техник A (AA-900869-001): "SHARED BY ME" → запись техника B → "[N] profiles" записи Cal ID
 * F_SUPERDUTY_1112_67LCA и части окна "MY SHARED ECU PROFILES".
 */
export class SharedProfilesTwoSectionsPage extends SharedCalIdProfilesLinkPage {
  /**
   * Находит части окна "MY SHARED ECU PROFILES" (списки профилей).
   * @returns Локатор частей окна в порядке отображения.
   */
  get windowSections(): Locator {
    return this.profilesWindow.locator('app-shared-by-me-ecu-profiles-list');
  }

  /**
   * Находит заголовок части окна по её порядковому номеру.
   * @param index Номер части окна, начиная с 0.
   * @returns Локатор заголовка.
   */
  findSectionTitleAt(index: number): Locator {
    return this.windowSections.nth(index).locator('.shared-by-me-ecu-profiles-list__title');
  }

  /**
   * Сценарий AA-900869-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B
   * и две части окна "MY SHARED ECU PROFILES".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" и текст пункта 1.1.
   */
  static async checkSharedProfilesTwoSections({
    sharedProfilesTwoSectionsPage: page,
    expectedResult,
  }: SharedProfilesTwoSectionsFixtures): Promise<void> {
    // Шаг 1: техник A нажимает "[N] profiles" записи Cal ID техника B.
    await page.openProfilesWindow();

    // 1.1: окно разделено ровно на две части.
    await page.checkElementCount(page.windowSections, data.sections.length, expectedResult);
    // 1.1: каждая часть на своём месте, видима и озаглавлена "ALREADY SHARED" / "AVAILABLE FOR SHARING".
    for (const [index, section] of data.sections.entries()) {
      await page.checkVisibility(page.findSectionTitleAt(index), expectedResult);
      await page.checkText(
        page.findSectionTitleAt(index),
        buildSectionTitle(section.title),
        expectedResult,
      );
    }
    const [alreadyShared, availableForSharing] = data.sections;
    // 1.1: часть "ALREADY SHARED" — список расшаренных профилей.
    await page.checkText(
      page.findSectionTitle(alreadyShared.kind),
      buildSectionTitle(alreadyShared.title),
      expectedResult,
    );
    // 1.1: часть "AVAILABLE FOR SHARING" — список профилей, доступных для шаринга.
    await page.checkText(
      page.findSectionTitle(availableForSharing.kind),
      buildSectionTitle(availableForSharing.title),
      expectedResult,
    );
  }
}

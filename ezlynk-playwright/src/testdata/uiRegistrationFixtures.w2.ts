import { mergeTests } from '@playwright/test';
import { registrationTest } from './registrationFixtures.w2.js';
import { test as defineUiTest } from '../uiFixtures.w2.js';
export const registrationTestWithEvidence = mergeTests(registrationTest, defineUiTest);
export { registrationTestWithEvidence as registrationTest };
export { registrationConfigured, expect } from './registrationFixtures.w2.js';

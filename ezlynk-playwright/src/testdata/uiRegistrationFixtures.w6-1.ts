import { mergeTests } from '@playwright/test';
import { registrationTest } from './registrationFixtures.w6-1.js';
import { test as defineUiTest } from '../uiFixtures.w6-1.js';
export const registrationTestWithEvidence = mergeTests(registrationTest, defineUiTest);
export { registrationTestWithEvidence as registrationTest };
export { registrationConfigured, expect } from './registrationFixtures.w6-1.js';

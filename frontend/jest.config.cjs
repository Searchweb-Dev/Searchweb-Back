// next-intl·use-intl 계열은 ESM 전용 패키지라 Jest(CommonJS)에서 ts-jest로 변환한다.
const ESM_PACKAGES = ['next-intl', 'use-intl', 'intl-messageformat', '@formatjs', 'icu-minify', '@eloqnt', '@schummar'];
const esmPattern = ESM_PACKAGES.map((name) => name.replace('/', '\\+')).join('|');

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'jsdom',
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
    '^.+\\.m?js$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json', diagnostics: false }],
  },
  transformIgnorePatterns: [`/node_modules/\\.pnpm/(?!(${esmPattern}))`],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
};

import '@testing-library/jest-dom';

// 시험 환경 기본 브라우저 언어를 한국어로 고정한다(jsdom 기본값 en-US). 영어 시험은 각 시험에서 바꾼다.
Object.defineProperty(window.navigator, 'languages', { value: ['ko-KR', 'ko'], configurable: true });
Object.defineProperty(window.navigator, 'language', { value: 'ko-KR', configurable: true });

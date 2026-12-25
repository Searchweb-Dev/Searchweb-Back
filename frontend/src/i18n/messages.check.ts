/**
 * ko·en 메시지 키 일치 검사 (설계 3.8절)
 * - 중첩 키 경로 집합의 차이를 never로 단언한다. 키 누락·초과가 있으면 tsc·next build 타입 검사가 실패한다.
 */
import type { koMessages } from './messages';
import type { enMessages } from './messages/en';

type KeyPaths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : KeyPaths<T[K], `${P}${K}.`>;
}[keyof T & string];

type KoKeys = KeyPaths<typeof koMessages>;
type EnKeys = KeyPaths<typeof enMessages>;

type AssertNever<T extends never> = T;

export type MissingInEnglish = AssertNever<Exclude<KoKeys, EnKeys>>;
export type ExtraInEnglish = AssertNever<Exclude<EnKeys, KoKeys>>;

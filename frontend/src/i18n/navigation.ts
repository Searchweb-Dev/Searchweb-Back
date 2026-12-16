/**
 * 전체 페이지 이동 (공개 언어 전환·Google 로그인 이동)
 * - 시험에서 이동을 가로챌 수 있게 한 곳으로 모은다.
 */
export function navigateTo(url: string) {
  window.location.assign(url);
}

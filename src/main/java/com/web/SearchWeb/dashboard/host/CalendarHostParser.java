package com.web.SearchWeb.dashboard.host;

/**
 * 달력 대표 사이트용 WHATWG URL 파서 경계(SPI).
 *
 * <p>설계 2부 3.3절: 승인된 정식 파서가 아직 없다(F-02 미해결). 이 인터페이스 구현은 제품 기본 빌드에 포함하지 않으며,
 * 현재는 테스트 프로필의 격리 후보(WebURL 0.3.0 고정 JAR) 어댑터만 존재한다. 구현이 없으면
 * {@link CalendarHostNormalizer#isAvailable()} 가 false 이고 API 는 대표 사이트를 "미확인"(null)으로 응답한다.</p>
 *
 * <p>계약: 실제 URL 문법 실패만 {@code null} 을 반환한다. 미지원·연결 오류·예기치 않은 내부 오류는 예외로 전파해야 하며
 * 파싱 실패로 흡수하면 안 된다(3.3절 파이프라인 6).</p>
 */
public interface CalendarHostParser {

    /**
     * @param url 앞뒤 공백·따옴표 정리와 스킴 보완을 마친 입력
     * @return 파싱 결과, 문법상 파싱 불가이면 null
     */
    ParsedUrl parse(String url);

    /** 보고용 식별자(예: "weburl-0.3.0-candidate"). */
    String id();

    /** protocol 은 WHATWG 형식("https:" 처럼 콜론 포함), hostname 은 WHATWG 파서가 정규화한 호스트. */
    record ParsedUrl(String protocol, String hostname) {
    }
}

package com.web.SearchWeb.dashboard.host;

import org.glavo.url.WebURL;
import org.glavo.url.WebURLParseException;
import org.springframework.stereotype.Component;

/**
 * 달력 대표 사이트용 제품 파서 (작업 55).
 *
 * <p>승인된 WebURL 0.3.0 수정판 고정 JAR({@code libs/weburl/weburl-0.3.0-searchweb.jar},
 * SHA-256 b8e434fe…fcd2, 빌드 시 verifyWeburlJar 로 검증)에 대한 유일한 제품 의존 경계다.
 * 수정 내용: WHATWG domain to ASCII 2026-06-25 개정(비엄격 ASCII 도메인은 xn-- 레이블이 있어도 소문자화)만 반영.
 * 고지: {@code META-INF/third-party/weburl/}.</p>
 *
 * <p>SPI 계약(CalendarHostParser): {@link WebURLParseException}(문법 실패)만 null, 그 밖의 오류는 전파한다.</p>
 */
@Component
public class WebUrlCalendarHostParser implements CalendarHostParser {

    public static final String ID = "weburl-0.3.0-searchweb (b8e434fe)";

    /** WebURL 로 파싱. 문법 실패만 null, 그 밖의 예외는 그대로 전파한다. */
    @Override
    public ParsedUrl parse(String url) {
        try {
            WebURL u = WebURL.parse(url);
            return new ParsedUrl(u.getWebProtocol(), u.getWebHostname());
        } catch (WebURLParseException e) {
            return null;
        }
    }

    @Override
    public String id() {
        return ID;
    }
}

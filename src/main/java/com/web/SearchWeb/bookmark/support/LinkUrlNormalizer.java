package com.web.SearchWeb.bookmark.support;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 링크 주소를 비교용 표준 주소(canonical URL)로 바꾼다.
 *
 * <ul>
 *   <li>디코딩하지 않은 경로·쿼리·프래그먼트를 그대로 비교한다. 쿼리 순서도 바꾸지 않는다.</li>
 *   <li>스킴·호스트는 소문자로, 스킴의 기본 포트·경로 끝의 {@code /}·빈 쿼리·빈 프래그먼트는 뺀다.</li>
 *   <li>추적용 파라미터({@code utm_*}, {@code fbclid}, {@code gclid})만 제거한다.</li>
 * </ul>
 */
public final class LinkUrlNormalizer {

    private static final Pattern HIERARCHICAL = Pattern.compile("^([a-zA-Z][a-zA-Z0-9+.-]*)://(.*)$", Pattern.DOTALL);
    /** mailto: 처럼 // 가 없는 스킴. host:8080 은 스킴으로 보지 않는다. */
    private static final Pattern OPAQUE = Pattern.compile("^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\\d).*$", Pattern.DOTALL);

    private static final Pattern PERCENT_ENCODED = Pattern.compile("%([0-9a-fA-F]{2})");

    private LinkUrlNormalizer() {
    }

    /** 표준 주소. 빈 값이면 빈 문자열. */
    public static String normalize(String url) {
        if (url == null || url.isBlank()) return "";
        String trimmed = url.trim();
        Parts parts = split(trimmed);
        if (parts == null) return trimmed;

        StringBuilder sb = new StringBuilder(parts.scheme()).append("://");
        if (parts.userInfo() != null) sb.append(parts.userInfo()).append('@');
        sb.append(parts.host());
        if (parts.port() != null && !isDefaultPort(parts.scheme(), parts.port())) sb.append(':').append(parts.port());

        String path = parts.path();
        sb.append(path.length() > 1 && path.endsWith("/") ? path.substring(0, path.length() - 1) : path);

        String query = removeTrackingParams(parts.query());
        if (!query.isEmpty()) sb.append('?').append(query);
        if (!parts.fragment().isEmpty()) sb.append('#').append(parts.fragment());
        return sb.toString();
    }

    /** 주소의 호스트(소문자). 호스트가 없으면 null. */
    public static String hostOf(String url) {
        if (url == null || url.isBlank()) return null;
        Parts parts = split(url.trim());
        return parts == null || parts.host().isEmpty() ? null : parts.host();
    }

    /**
     * 예전 기준의 표준 주소(쿼리는 유튜브 v 만 남기고 포트·프래그먼트를 버린다).
     * 이미 저장된 링크를 찾을 때만 쓰며, 새 링크는 이 값으로 만들지 않는다.
     */
    public static String legacyNormalize(String url) {
        if (url == null || url.isBlank()) return "";
        try {
            URI uri = new URI(url.trim()).normalize();
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "https";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            String path = uri.getPath() != null ? uri.getPath() : "";
            if (path.length() > 1 && path.endsWith("/")) path = path.substring(0, path.length() - 1);
            String query = uri.getQuery() == null ? "" : Arrays.stream(uri.getQuery().split("&"))
                    .filter(param -> param.startsWith("v="))
                    .collect(Collectors.joining("&"));
            return scheme + "://" + host + path + (query.isEmpty() ? "" : "?" + query);
        } catch (Exception e) {
            return url.trim();
        }
    }

    /**
     * 표준 주소와 예전 기준의 주소가 경로의 퍼센트 인코딩만 다른지 여부.
     * 쿼리·포트·프래그먼트가 있거나, 디코딩하면 뜻이 달라지는 문자(%2F, %3F 등)가 있으면 false 다.
     */
    public static boolean differsOnlyByPathEncoding(String url) {
        String canonical = normalize(url);
        Matcher m = PERCENT_ENCODED.matcher(canonical);
        while (m.find()) {
            char c = (char) Integer.parseInt(m.group(1), 16);
            boolean safe = c >= 0x80 || c == ' ' || "-._~".indexOf(c) >= 0 || (c < 0x80 && Character.isLetterOrDigit(c));
            if (!safe) return false;
        }
        try {
            URI uri = new URI(canonical);
            return uri.getHost() != null
                    && uri.getPath().indexOf('\uFFFD') < 0 // UTF-8 이 아닌 바이트는 모두 이 글자로 바뀌어 구분되지 않는다
                    && legacyNormalize(url).equals(uri.getScheme() + "://" + uri.getRawAuthority() + uri.getPath())
                    && uri.getRawQuery() == null && uri.getRawFragment() == null;
        } catch (URISyntaxException e) {
            return false;
        }
    }

    private static Parts split(String url) {
        String scheme = "https";
        String rest = url;
        Matcher m = HIERARCHICAL.matcher(url);
        if (m.matches()) {
            scheme = m.group(1).toLowerCase(Locale.ROOT);
            rest = m.group(2);
        } else if (OPAQUE.matcher(url).matches()) {
            return null;
        }

        String fragment = "";
        int hash = rest.indexOf('#');
        if (hash >= 0) {
            fragment = rest.substring(hash + 1);
            rest = rest.substring(0, hash);
        }
        String query = "";
        int question = rest.indexOf('?');
        if (question >= 0) {
            query = rest.substring(question + 1);
            rest = rest.substring(0, question);
        }
        int slash = rest.indexOf('/');
        String authority = slash >= 0 ? rest.substring(0, slash) : rest;
        String path = slash >= 0 ? rest.substring(slash) : "";

        int at = authority.lastIndexOf('@');
        String userInfo = at >= 0 ? authority.substring(0, at) : null;
        String hostPort = authority.substring(at + 1);
        int colon = hostPort.lastIndexOf(':');
        boolean hasPort = colon > hostPort.lastIndexOf(']'); // [::1] 의 콜론은 포트 구분이 아니다
        String host = hasPort ? hostPort.substring(0, colon) : hostPort;
        String port = hasPort && colon + 1 < hostPort.length() ? hostPort.substring(colon + 1) : null;
        return new Parts(scheme, userInfo, host.toLowerCase(Locale.ROOT), port, path, query, fragment);
    }

    private static boolean isDefaultPort(String scheme, String port) {
        return ("http".equals(scheme) && "80".equals(port)) || ("https".equals(scheme) && "443".equals(port));
    }

    private static String removeTrackingParams(String query) {
        return Arrays.stream(query.split("&", -1))
                .filter(param -> !isTrackingParam(param))
                .collect(Collectors.joining("&"));
    }

    private static boolean isTrackingParam(String param) {
        int eq = param.indexOf('=');
        String name = (eq >= 0 ? param.substring(0, eq) : param).toLowerCase(Locale.ROOT);
        return name.startsWith("utm_") || name.equals("fbclid") || name.equals("gclid");
    }

    private record Parts(String scheme, String userInfo, String host, String port, String path, String query, String fragment) {
    }
}

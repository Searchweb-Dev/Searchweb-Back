package com.web.SearchWeb.config.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

/**
 * 로그인을 허용하는 브라우저 확장 목록.
 * 스토어에 공개한 확장은 코드의 ID로 항상 허용하고, 환경변수는 개발용 확장을 더할 때만 쓴다.
 */
@Component
public class ExtensionClients {

    private static final String REDIRECT_HOST_SUFFIX = ".chromiumapp.org";

    private final List<URI> redirectUris;
    private final List<String> origins;

    public ExtensionClients(@Value("${app.extension.store-id}") String storeId,
                            @Value("${app.extension.allowed-redirect-uris:}") String extraRedirectUris,
                            @Value("${app.extension.allowed-origins:}") String extraOrigins) {
        this.redirectUris = Stream.concat(Stream.of("https://" + storeId + REDIRECT_HOST_SUFFIX + "/callback"), split(extraRedirectUris))
                .map(ExtensionClients::parse)
                .filter(uri -> uri != null && uri.getScheme() != null && uri.getHost() != null)
                .toList();
        this.origins = Stream.concat(Stream.of("chrome-extension://" + storeId), split(extraOrigins)).distinct().toList();
    }

    /** CORS에서 허용할 확장 주소. */
    public List<String> origins() {
        return origins;
    }

    /** 로그인 뒤 돌아가도 되는 확장 주소인지 확인한다. (Open Redirect 방지) */
    public boolean isAllowedRedirectUri(String uri) {
        URI target = parse(uri);
        return target != null && redirectUris.stream().anyMatch(allowed -> isSame(allowed, target));
    }

    /** 허용 여부와 상관없이 확장이 시작한 로그인인지 확인한다. */
    public boolean isExtensionRedirectUri(String uri) {
        URI target = parse(uri);
        return target != null && target.getHost() != null && target.getHost().toLowerCase().endsWith(REDIRECT_HOST_SUFFIX);
    }

    private static Stream<String> split(String values) {
        return Arrays.stream(values.split(",")).map(String::trim).filter(StringUtils::hasText);
    }

    private static URI parse(String uri) {
        try {
            return StringUtils.hasText(uri) ? URI.create(uri) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static boolean isSame(URI allowed, URI target) {
        return allowed.getScheme().equalsIgnoreCase(target.getScheme())
                && allowed.getHost().equalsIgnoreCase(target.getHost())
                && allowed.getPort() == target.getPort()
                && path(allowed).equals(path(target));
    }

    private static String path(URI uri) {
        return StringUtils.hasText(uri.getPath()) ? uri.getPath() : "/";
    }
}

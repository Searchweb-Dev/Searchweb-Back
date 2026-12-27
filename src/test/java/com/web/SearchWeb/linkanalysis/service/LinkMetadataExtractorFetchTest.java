package com.web.SearchWeb.linkanalysis.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** 실제 HTTP 로 확인한다. 127.0.0.2 를 공개 서버로 취급하고, 127.0.0.1 은 실제 규칙대로 내부 서버다. */
class LinkMetadataExtractorFetchTest {

    private HttpServer publicServer;
    private HttpServer internalServer;
    private final AtomicInteger internalHits = new AtomicInteger();
    private String publicUrl;
    private String internalUrl;

    private final LinkMetadataExtractor extractor = new LinkMetadataExtractor(new ObjectMapper(), new OutboundUrlGuard() {
        @Override
        protected boolean isBlocked(InetAddress address) {
            return !"127.0.0.2".equals(address.getHostAddress()) && super.isBlocked(address);
        }
    });

    @BeforeEach
    void start() throws IOException {
        publicServer = HttpServer.create(new InetSocketAddress("127.0.0.2", 0), 0);
        internalServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        publicUrl = "http://127.0.0.2:" + publicServer.getAddress().getPort();
        internalUrl = "http://127.0.0.1:" + internalServer.getAddress().getPort();
        internalServer.createContext("/", ex -> {
            internalHits.incrementAndGet();
            respond(ex, 200, "text/html", "<title>secret</title>");
        });
        publicServer.createContext("/page", ex -> respond(ex, 200, "text/html; charset=utf-8", "<title>공개 페이지</title>"));
        publicServer.createContext("/xhtml", ex -> respond(ex, 200, "application/xhtml+xml", "<html><head><title>xhtml</title></head></html>"));
        publicServer.createContext("/pdf", ex -> respond(ex, 200, "application/pdf", "%PDF"));
        publicServer.createContext("/missing", ex -> respond(ex, 404, "text/html", "<title>not found</title>"));
        publicServer.createContext("/to-internal", ex -> redirect(ex, internalUrl + "/admin"));
        publicServer.createContext("/to-file", ex -> redirect(ex, "file:///etc/hostname"));
        // /hop/N 은 N 번 더 이동한 뒤 /page 에 도착한다
        publicServer.createContext("/hop/", ex -> {
            int left = Integer.parseInt(ex.getRequestURI().getPath().substring("/hop/".length()));
            redirect(ex, left <= 1 ? "/page" : "/hop/" + (left - 1));
        });
        publicServer.createContext("/set-cookie", ex -> {
            ex.getResponseHeaders().add("Set-Cookie", "seen=1; Path=/");
            redirect(ex, "need-cookie");
        });
        publicServer.createContext("/need-cookie", ex -> {
            String cookie = ex.getRequestHeaders().getFirst("Cookie");
            respond(ex, 200, "text/html", "<title>" + (cookie != null && cookie.contains("seen=1") ? "cookie ok" : "no cookie") + "</title>");
        });
        publicServer.start();
        internalServer.start();
    }

    @AfterEach
    void stop() {
        publicServer.stop(0);
        internalServer.stop(0);
    }

    @Test
    void readsPublicPageAndFollowsNormalRedirects() {
        assertThat(title("/page")).isEqualTo("공개 페이지");
        assertThat(title("/xhtml")).isEqualTo("xhtml");
        assertThat(title("/hop/5")).isEqualTo("공개 페이지");
        assertThat(title("/set-cookie")).isEqualTo("cookie ok");
    }

    @Test
    void fallsBackToDomainWhenPageIsNotReadable() {
        assertThat(title("/hop/6")).isEqualTo("127.0.0.2");
        assertThat(title("/pdf")).isEqualTo("127.0.0.2");
        assertThat(title("/missing")).isEqualTo("127.0.0.2");
        assertThat(title("/to-file")).isEqualTo("127.0.0.2");
    }

    @Test
    void neverConnectsToInternalServer() {
        assertThat(extractor.extract(internalUrl + "/admin").getTitle()).isEqualTo("127.0.0.1");
        assertThat(extractor.extract("http://localhost:" + internalServer.getAddress().getPort() + "/").getTitle()).isEqualTo("localhost");
        assertThat(title("/to-internal")).isEqualTo("127.0.0.2");
        assertThat(internalHits).hasValue(0);
    }

    private String title(String path) {
        return extractor.extract(publicUrl + path).getTitle();
    }

    private static void redirect(HttpExchange ex, String location) throws IOException {
        ex.getResponseHeaders().add("Location", location);
        respond(ex, 302, "application/json", "{}");
    }

    private static void respond(HttpExchange ex, int status, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", type);
        ex.sendResponseHeaders(status, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }
}

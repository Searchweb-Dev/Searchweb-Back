package com.web.SearchWeb.linkanalysis.service;

import com.web.SearchWeb.linkanalysis.error.LinkAnalysisErrorCode;
import com.web.SearchWeb.linkanalysis.error.LinkAnalysisException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.InetAddress;
import java.net.UnknownHostException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OutboundUrlGuardTest {

    private final OutboundUrlGuard guard = new OutboundUrlGuard();

    @ParameterizedTest
    @ValueSource(strings = {
            "http://127.0.0.1/", "http://127.1/", "http://2130706433/", "http://localhost:8080/",
            "http://10.1.2.3/", "http://172.16.0.1/", "http://192.168.0.1/", "http://169.254.169.254/latest/meta-data",
            "http://0.0.0.0/", "http://100.64.0.1/", "http://100.127.255.255/", "http://224.0.0.1/", "http://255.255.255.255/",
            "http://[::1]/", "http://[::]/", "http://[fe80::1]/", "http://[fc00::1]/", "http://[fd12::1]/", "http://[ff02::1]/",
            "http://[::ffff:127.0.0.1]/", "http://[::127.0.0.1]/", "http://[::ffff:0:10.0.0.1]/",
            "http://[64:ff9b::a00:1]/", "http://[2002:7f00:1::]/",
            "http://public.test@127.0.0.1/", "http://127。0。0。1/", "HTTP://127.0.0.1/",
    })
    void blocksInternalAddresses(String url) {
        assertCode(url, LinkAnalysisErrorCode.BLOCKED_HOST);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ftp://93.184.216.34/", "file:///etc/passwd", "javascript:alert(1)", "93.184.216.34/p", "http:///p"})
    void rejectsUnsupportedUrls(String url) {
        assertCode(url, LinkAnalysisErrorCode.INVALID_URL);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://93.184.216.34/p?q=1", "https://8.8.8.8:8443/", "http://172.32.0.1/", "http://100.128.0.1/",
            "http://[2606:4700:4700::1111]/", "http://[64:ff9b::808:808]/",
    })
    void allowsPublicAddresses(String url) {
        assertThat(guard.check(url).toString()).isEqualTo(url);
    }

    @Test
    void blocksDomainWhenAnyResolvedAddressIsInternal() {
        OutboundUrlGuard mixed = new OutboundUrlGuard() {
            @Override
            protected InetAddress[] resolve(String host) throws UnknownHostException {
                return new InetAddress[]{InetAddress.getByName("93.184.216.34"), InetAddress.getByName("10.0.0.1")};
            }
        };
        assertThatThrownBy(() -> mixed.check("https://mixed.test/"))
                .isInstanceOfSatisfying(LinkAnalysisException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(LinkAnalysisErrorCode.BLOCKED_HOST));
    }

    @Test
    void returnsTheHostThatWasChecked() {
        OutboundUrlGuard publicOnly = new OutboundUrlGuard() {
            @Override
            protected InetAddress[] resolve(String host) throws UnknownHostException {
                assertThat(host).isEqualTo("xn--bj0bj06e.test");
                return new InetAddress[]{InetAddress.getByName("93.184.216.34")};
            }
        };
        assertThat(publicOnly.check("https://user:pw@한글.test/p?q=1#f").toString())
                .isEqualTo("https://xn--bj0bj06e.test/p?q=1");
    }

    private void assertCode(String url, LinkAnalysisErrorCode code) {
        assertThatThrownBy(() -> guard.check(url))
                .isInstanceOfSatisfying(LinkAnalysisException.class, e -> assertThat(e.getErrorCode()).isEqualTo(code));
    }
}

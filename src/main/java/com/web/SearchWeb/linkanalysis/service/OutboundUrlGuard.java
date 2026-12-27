package com.web.SearchWeb.linkanalysis.service;

import com.web.SearchWeb.linkanalysis.error.LinkAnalysisErrorCode;
import com.web.SearchWeb.linkanalysis.error.LinkAnalysisException;
import org.springframework.stereotype.Component;

import java.net.IDN;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.MalformedURLException;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.Arrays;

/**
 * 서버가 외부 주소에 접속하기 직전에 부르는 검사.
 * - http/https 만 허용한다.
 * - 도메인이 가리키는 모든 IP 를 확인해 하나라도 공인 주소가 아니면 거절한다.
 * - 리다이렉트를 따라갈 때도 이동할 주소마다 다시 불러야 한다.
 */
@Component
public class OutboundUrlGuard {

    /**
     * 접속해도 되는 주소인지 확인한다.
     *
     * @return 검사한 호스트 그대로 접속할 URL (국제화 도메인은 ASCII 로 바꾸고 사용자 정보는 뺀다)
     * @throws LinkAnalysisException 형식이 잘못됐으면 INVALID_URL, 내부 주소면 BLOCKED_HOST
     */
    public URL check(String url) {
        if (url == null || url.isBlank()) {
            throw LinkAnalysisException.of(LinkAnalysisErrorCode.INVALID_URL);
        }
        try {
            // 실제 접속에 쓰는 java.net.URL 로 해석해, 검사한 호스트와 접속하는 호스트가 달라지지 않게 한다
            URL parsed = new URL(url.trim());
            String scheme = parsed.getProtocol();
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                throw LinkAnalysisException.of(LinkAnalysisErrorCode.INVALID_URL);
            }
            if (parsed.getHost() == null || parsed.getHost().isBlank()) {
                throw LinkAnalysisException.of(LinkAnalysisErrorCode.INVALID_URL);
            }
            String host = IDN.toASCII(parsed.getHost());
            if (Arrays.stream(resolve(host)).anyMatch(this::isBlocked)) {
                throw LinkAnalysisException.of(LinkAnalysisErrorCode.BLOCKED_HOST);
            }
            return new URL(scheme, host, parsed.getPort(), parsed.getFile());
        } catch (MalformedURLException | UnknownHostException | IllegalArgumentException e) {
            throw LinkAnalysisException.of(LinkAnalysisErrorCode.INVALID_URL);
        }
    }

    /** 도메인이 가리키는 모든 IP. 시험에서 바꿔 끼울 수 있다. */
    protected InetAddress[] resolve(String host) throws UnknownHostException {
        return InetAddress.getAllByName(host);
    }

    /** 공인 인터넷 주소가 아니면 true. */
    protected boolean isBlocked(InetAddress address) {
        if (address.isLoopbackAddress()           // 127.0.0.0/8, ::1
                || address.isLinkLocalAddress()   // 169.254.0.0/16(클라우드 메타데이터), fe80::/10
                || address.isSiteLocalAddress()   // 10/8, 172.16/12, 192.168/16, fec0::/10
                || address.isAnyLocalAddress()    // 0.0.0.0, ::
                || address.isMulticastAddress()) {
            return true;
        }
        byte[] ip = address.getAddress();
        return address instanceof Inet6Address ? isBlockedIpv6(ip) : isBlockedIpv4(ip);
    }

    private boolean isBlockedIpv4(byte[] ip) {
        int a = ip[0] & 0xff;
        int b = ip[1] & 0xff;
        int c = ip[2] & 0xff;
        return a == 0                                  // 0.0.0.0/8
                || (a == 100 && b >= 64 && b <= 127)   // 100.64.0.0/10 (통신사 내부망)
                || (a == 192 && b == 0 && c == 0)      // 192.0.0.0/24
                || (a == 198 && (b == 18 || b == 19))  // 198.18.0.0/15 (성능 시험용)
                || a >= 240;                           // 240.0.0.0/4, 브로드캐스트
    }

    private boolean isBlockedIpv6(byte[] ip) {
        if ((ip[0] & 0xfe) == 0xfc) return true;                       // fc00::/7
        if (startsWith(ip, 0x20, 0x01, 0x00, 0x00)) return true;       // 2001::/32 (Teredo)
        if (startsWith(ip, 0x20, 0x02)) return isEmbeddedBlocked(ip, 2); // 2002::/16 (6to4)
        if (startsWith(ip, 0x00, 0x64, 0xff, 0x9b)) return isEmbeddedBlocked(ip, 12); // 64:ff9b::/96 (NAT64)
        // ::a.b.c.d, ::ffff:a.b.c.d, ::ffff:0:a.b.c.d
        boolean ipv4InLowBits = true;
        for (int i = 0; i < 8; i++) ipv4InLowBits &= ip[i] == 0;
        return ipv4InLowBits && isEmbeddedBlocked(ip, 12);
    }

    private boolean isEmbeddedBlocked(byte[] ip, int offset) {
        try {
            return isBlocked(InetAddress.getByAddress(Arrays.copyOfRange(ip, offset, offset + 4)));
        } catch (UnknownHostException e) {
            return true;
        }
    }

    private static boolean startsWith(byte[] ip, int... prefix) {
        for (int i = 0; i < prefix.length; i++) {
            if ((ip[i] & 0xff) != prefix[i]) return false;
        }
        return true;
    }
}

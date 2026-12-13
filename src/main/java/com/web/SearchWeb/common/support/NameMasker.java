package com.web.SearchWeb.common.support;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * NameMasker
 * - 실명 가운데 마스킹 공통 유틸 (명세 2.2절, 기술 설계 6.5절)
 * - 앞뒤 공백 제거, 내부 공백 유지, 사용자가 보는 한 글자(확장 글자 묶음) 단위
 * - 공백 아닌 글자 수 n: 1 → *, 2 → 첫 글자 + *, 3 이상 → 첫·끝 글자만 보이고 사이 글자마다 *
 * - null·빈 값·공백만 → null (화면은 —)
 */
public final class NameMasker {

    /** 확장 글자 묶음(grapheme cluster). */
    private static final Pattern GRAPHEME = Pattern.compile("\\X");
    private static final char ZWJ = '\u200D';

    private NameMasker() {
    }

    public static String mask(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.strip();
        if (trimmed.isEmpty()) {
            return null;
        }
        List<String> clusters = split(trimmed);
        int letters = 0;
        for (String c : clusters) {
            if (!isBlank(c)) {
                letters++;
            }
        }
        StringBuilder out = new StringBuilder();
        int seen = 0;
        for (String c : clusters) {
            if (isBlank(c)) {
                out.append(c);
                continue;
            }
            seen++;
            boolean visible;
            if (letters == 1) {
                visible = false;
            } else if (letters == 2) {
                visible = seen == 1;
            } else {
                visible = seen == 1 || seen == letters;
            }
            out.append(visible ? c : "*");
        }
        return out.toString();
    }

    /**
     * 글자 묶음으로 나눈다.
     * 보정(TD-07): 정규식 \X 가 ZWJ 이음 이모지를 나누는 런타임이면 ZWJ 앞뒤 묶음을 다시 붙인다.
     */
    static List<String> split(String s) {
        List<String> raw = new ArrayList<>();
        Matcher m = GRAPHEME.matcher(s);
        while (m.find()) {
            raw.add(m.group());
        }
        List<String> merged = new ArrayList<>();
        for (String c : raw) {
            if (!merged.isEmpty()) {
                String last = merged.get(merged.size() - 1);
                if (last.charAt(last.length() - 1) == ZWJ || c.charAt(0) == ZWJ) {
                    merged.set(merged.size() - 1, last + c);
                    continue;
                }
            }
            merged.add(c);
        }
        return merged;
    }

    private static boolean isBlank(String cluster) {
        return cluster.isBlank();
    }
}

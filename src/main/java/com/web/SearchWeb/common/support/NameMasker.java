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
        String trimmed = stripSpaces(raw);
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
     * 붙이는 것은 ZWJ 양쪽이 모두 그림 글자(이모지)일 때만이다. 이모지가 아닌 글자를 ZWJ 로 이은 이름은
     * 글자마다 따로 세어 가운데 글자가 가려지게 한다.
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
                boolean zwjBetween = last.charAt(last.length() - 1) == ZWJ || c.charAt(0) == ZWJ;
                if (zwjBetween && isPictographic(last.codePointAt(0)) && joinsAsEmoji(c)) {
                    merged.set(merged.size() - 1, last + c);
                    continue;
                }
            }
            merged.add(c);
        }
        return merged;
    }

    /** 이어 붙일 묶음: 앞의 ZWJ 를 건너뛴 첫 글자가 그림 글자이거나, ZWJ 만으로 된 묶음. */
    private static boolean joinsAsEmoji(String cluster) {
        int i = 0;
        while (i < cluster.length() && cluster.charAt(i) == ZWJ) {
            i++;
        }
        return i == cluster.length() || isPictographic(cluster.codePointAt(i));
    }

    /**
     * 그림 글자(이모지) 판정. Java 17 에는 Extended_Pictographic 판정이 없어 일반 분류 "기타 기호(So)"와
     * 이모지 영역(U+1F000~U+1FFFD, Java 17 문자표에 아직 없는 새 이모지 포함)으로 판단한다. 문자(L*)는 해당하지 않는다.
     */
    private static boolean isPictographic(int cp) {
        return Character.getType(cp) == Character.OTHER_SYMBOL || (cp >= 0x1F000 && cp <= 0x1FFFD);
    }

    /** 공백 판정: Java 공백 문자 + 유니코드 공백 분류(줄바꿈 방지 공백 U+00A0 등 포함). */
    private static boolean isSpace(int cp) {
        return Character.isWhitespace(cp) || Character.isSpaceChar(cp);
    }

    /** 앞뒤 공백 제거(isSpace 기준). */
    private static String stripSpaces(String s) {
        int start = 0;
        int end = s.length();
        while (start < end && isSpace(s.codePointAt(start))) {
            start += Character.charCount(s.codePointAt(start));
        }
        while (end > start && isSpace(s.codePointBefore(end))) {
            end -= Character.charCount(s.codePointBefore(end));
        }
        return s.substring(start, end);
    }

    private static boolean isBlank(String cluster) {
        return cluster.codePoints().allMatch(NameMasker::isSpace);
    }
}

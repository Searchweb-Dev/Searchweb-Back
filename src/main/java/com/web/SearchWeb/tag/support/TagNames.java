package com.web.SearchWeb.tag.support;

import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.CommonErrorCode;
import com.web.SearchWeb.tag.error.TagErrorCode;
import com.web.SearchWeb.tag.error.TagException;

import java.util.Arrays;
import java.util.List;

/** 태그 이름 규칙. 쉼표로 구분하고, 이름 안의 띄어쓰기는 그대로 둔다. */
public final class TagNames {

    private static final int MAX_LENGTH = 50; // member_tag.tag_name 칸 길이

    private TagNames() {
    }

    /** 쉼표로 구분한 태그 문자열을 이름 목록으로 바꾼다. 빈 값과 중복은 뺀다. */
    public static List<String> parse(String tags) {
        return Arrays.stream(tags.split(","))
                .map(String::strip)
                .filter(name -> !name.isEmpty())
                .distinct()
                .map(TagNames::requireValidLength)
                .toList();
    }

    /** 태그 하나의 이름. 쉼표가 들어가면 링크에 붙일 때 둘로 나뉘므로 받지 않는다. */
    public static String normalize(String tagName) {
        if (tagName == null || tagName.isBlank() || tagName.contains(",")) {
            throw BusinessException.from(CommonErrorCode.INVALID_INPUT);
        }
        return requireValidLength(tagName.strip());
    }

    private static String requireValidLength(String name) {
        if (name.codePointCount(0, name.length()) > MAX_LENGTH) {
            throw new TagException(TagErrorCode.TAG_NAME_TOO_LONG);
        }
        return name;
    }
}

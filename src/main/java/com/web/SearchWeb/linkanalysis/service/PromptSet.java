package com.web.SearchWeb.linkanalysis.service;

import org.springframework.ai.chat.prompt.PromptTemplate;

/**
 * 언어별 링크 분석 프롬프트 묶음
 * - 시스템 프롬프트, 강화형·기본형 사용자 템플릿, 프롬프트 변수에 들어가는 고정 라벨
 */
record PromptSet(String system,
                 PromptTemplate enrichedTemplate,
                 PromptTemplate basicTemplate,
                 Labels labels) {

    /**
     * 프롬프트 변수 고정 라벨
     * - systemFolderName: 미분류 폴더를 AI에 소개할 이름(null이면 DB 이름 그대로)
     * - basicSystemFolderName: 기본형 폴더 목록의 미분류 폴더 이름(null이면 DB 이름 그대로)
     */
    record Labels(String none,
                  String emptyFolders,
                  String systemFolderName,
                  String systemFolderMarker,
                  String basicSystemFolderName,
                  String hashtagsLabel,
                  String representativeLinksLabel,
                  String highContextInstruction,
                  String lowContextInstruction) {
    }

    static final Labels KO_LABELS = new Labels(
            "없음",
            "미분류",
            null,
            " (시스템 폴더 - 분석 불가 시에만)",
            null,
            "\n  해시태그(빈도): [",
            "\n  대표 링크: ",
            """
                    context: HIGH_CONTEXT
                    folder: 기존 폴더 강한 일치 우선, 없으면 신규 제안""",
            """
                    context: LOW_CONTEXT
                    folder: 링크 내용 기반 신규 제안 우선, 강한 기존 일치만 재사용""");

    static final Labels EN_LABELS = new Labels(
            "none",
            "Unsorted",
            "Unsorted",
            " (system folder - only when analysis is impossible)",
            "Unsorted (system folder)",
            "\n  Hashtags (frequency): [",
            "\n  Representative links: ",
            """
                    context: HIGH_CONTEXT
                    folder: prefer a strong match with an existing folder; otherwise propose a new one""",
            """
                    context: LOW_CONTEXT
                    folder: prefer proposing a new folder based on the link content; reuse an existing folder only on a strong match""");
}

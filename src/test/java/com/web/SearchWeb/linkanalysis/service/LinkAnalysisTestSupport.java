package com.web.SearchWeb.linkanalysis.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 링크 분석 서비스 시험 도우미
 * - @Value Resource 필드를 실제 application.properties 값(classpath)으로 채우고 init()을 실행한다.
 */
final class LinkAnalysisTestSupport {

    private LinkAnalysisTestSupport() {
    }

    static void initWithClasspathPrompts(LinkAnalysisServiceImpl service) throws Exception {
        Properties props = new Properties();
        try (InputStream in = new ClassPathResource("application.properties").getInputStream()) {
            props.load(new InputStreamReader(in, StandardCharsets.UTF_8));
        }
        for (Field field : LinkAnalysisServiceImpl.class.getDeclaredFields()) {
            Value value = field.getAnnotation(Value.class);
            if (value == null || !Resource.class.isAssignableFrom(field.getType())) continue;
            String location = resolve(value.value(), props);
            if (!location.startsWith("classpath:")) {
                throw new IllegalStateException("not a classpath resource: " + location);
            }
            ReflectionTestUtils.setField(service, field.getName(),
                    new ClassPathResource(location.substring("classpath:".length())));
        }
        Method init = LinkAnalysisServiceImpl.class.getDeclaredMethod("init");
        init.setAccessible(true);
        init.invoke(service);
    }

    static String classpathText(String path) throws IOException {
        return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String resolve(String expression, Properties props) {
        Pattern p = Pattern.compile("\\$\\{([^}:]+)}");
        String current = expression;
        for (int i = 0; i < 5; i++) {
            Matcher m = p.matcher(current);
            StringBuilder sb = new StringBuilder();
            boolean found = false;
            while (m.find()) {
                found = true;
                String v = props.getProperty(m.group(1));
                if (v == null) throw new IllegalStateException("missing property " + m.group(1));
                m.appendReplacement(sb, Matcher.quoteReplacement(v.trim()));
            }
            m.appendTail(sb);
            current = sb.toString();
            if (!found) break;
        }
        return current;
    }
}

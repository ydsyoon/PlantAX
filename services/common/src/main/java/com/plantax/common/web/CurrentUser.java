package com.plantax.common.web;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

public record CurrentUser(String id, Set<String> roles) {

    public static final String USER_HEADER = "X-User-Id";
    public static final String ROLES_HEADER = "X-User-Roles";
    public static final CurrentUser SYSTEM = new CurrentUser("system", Set.of());

    public static CurrentUser get() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs)) {
            return SYSTEM;
        }
        return from(attrs.getRequest());
    }

    public static CurrentUser from(HttpServletRequest request) {
        String id = request.getHeader(USER_HEADER);
        if (id == null || id.isBlank()) {
            return SYSTEM;
        }
        String rolesHeader = request.getHeader(ROLES_HEADER);
        Set<String> roles = rolesHeader == null ? Set.of()
                : Arrays.stream(rolesHeader.split(",")).map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
        return new CurrentUser(id, roles);
    }

    public boolean hasAnyRole(String... wanted) {
        if (this == SYSTEM || roles.isEmpty()) {
            return true;
        }
        return Arrays.stream(wanted).anyMatch(roles::contains) || roles.contains("ADMIN");
    }
}

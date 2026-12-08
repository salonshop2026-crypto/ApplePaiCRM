package com.management.controller;

import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthenticatedProfileController {
    private final JdbcTemplate jdbcTemplate;

    public AuthenticatedProfileController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal Jwt jwt) {
        return jdbcTemplate.queryForMap("""
            select user_name, full_name, email,
                   case when role = 'SUPER_ADMIN' then 'ADMIN' else role end as role,
                   shop_id, first_login, is_active
              from public.profiles
             where id = cast(? as uuid)
            """, jwt.getSubject());
    }
}

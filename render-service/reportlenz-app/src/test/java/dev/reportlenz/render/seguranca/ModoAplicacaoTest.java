package dev.reportlenz.render.seguranca;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Modo {@code aplicacao} (ADR-026 §3, ADR-028 §6): a aplicação autentica (aqui,
 * HTTP Basic) e concede as authorities reportlenz-*; o ReportLenz confere a
 * mesma matriz de papéis do modo keycloak.
 */
@SpringBootTest(properties = {"reportlenz.seguranca.modo=aplicacao", "reportlenz.seguranca.habilitada=true"})
@AutoConfigureMockMvc
@Import(ModoAplicacaoTest.SegurancaDaAplicacao.class)
class ModoAplicacaoTest {

    @TestConfiguration
    static class SegurancaDaAplicacao {

        @Bean
        SecurityFilterChain cadeiaDaAplicacao(HttpSecurity http) throws Exception {
            http.userDetailsService(usuarios())
                    .authorizeHttpRequests(a -> a.anyRequest().authenticated())
                    .httpBasic(Customizer.withDefaults())
                    .csrf(c -> c.disable());
            return http.build();
        }

        @Bean
        UserDetailsService usuarios() {
            return new InMemoryUserDetailsManager(
                    User.withUsername("designer").password("{noop}s").authorities(ConfiguracaoDeSeguranca.DESIGNER).build(),
                    User.withUsername("impressor").password("{noop}s").authorities(ConfiguracaoDeSeguranca.IMPRESSOR).build(),
                    User.withUsername("comum").password("{noop}s").authorities("ROLE_USER").build());
        }
    }

    @Autowired
    private MockMvc mvc;

    @Test
    void semAutenticacaoAAplicacaoResponde401() throws Exception {
        mvc.perform(get("/documentos/tipos")).andExpect(status().isUnauthorized());
    }

    @Test
    void cenarioDoSpec_matrizDePapeisValeNoModoAplicacao() throws Exception {
        mvc.perform(get("/documentos/tipos").with(httpBasic("designer", "s"))).andExpect(status().isOk());
        // Autenticado pela aplicação, mas sem o papel do ReportLenz.
        mvc.perform(get("/documentos/tipos").with(httpBasic("comum", "s")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.codigo").value("ACESSO_NEGADO"));
        // Designer não imprime; impressor não desenha.
        mvc.perform(post("/documentos/x/pdf").with(httpBasic("designer", "s")).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/documentos/x/pdf").with(httpBasic("impressor", "s")).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isNotFound());
        mvc.perform(post("/render/preview").with(httpBasic("impressor", "s")).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
    }
}

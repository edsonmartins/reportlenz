package com.empresa.pedidos;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/**
 * O tratador global DA APLICAÇÃO, como os ERPs costumam ter: toda exceção de runtime vira 500. O do ReportLenz tem precedência nas
 * rotas dele (0.2.1); sem isso, o 404 de um documento fora do alcance sairia daqui como 500 (DocumentoPorTipoTest).
 */
@RestControllerAdvice
public class ErrosDaAplicacao {

    @ExceptionHandler(RuntimeException.class)
    ResponseEntity<Map<String, String>> qualquerErro(RuntimeException e) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("erro", "erro interno da aplicação"));
    }
}

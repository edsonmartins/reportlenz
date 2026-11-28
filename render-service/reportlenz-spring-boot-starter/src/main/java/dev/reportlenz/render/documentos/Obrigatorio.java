package dev.reportlenz.render.documentos;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Componente de record exigido no payload: entra no {@code required} do
 * {@code inputSchema} gerado por {@link ContratoDeRecord}. Primitivos já são
 * exigidos.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.RECORD_COMPONENT, ElementType.FIELD, ElementType.PARAMETER})
public @interface Obrigatorio {}

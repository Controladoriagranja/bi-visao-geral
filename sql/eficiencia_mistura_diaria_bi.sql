-- Instalar no PostgreSQL pela rotina existente. Somente view de leitura.
-- A API do Portal descobre views no schema fabrica_racao.
-- Mesma população e regra de ProducaoFormulaData.orderEfficiency:
-- erro comprovado prevalece sobre ingrediente sem base; sem ingredientes não aprova.
CREATE OR REPLACE VIEW fabrica_racao.eficiencia_mistura_diaria_bi AS
WITH desvios AS (
 SELECT o.id AS ordem_id,o.data_producao,i.id AS ingrediente_id,
   CASE WHEN i.uso_kg IS NOT NULL AND i.quantidade_calculo IS NOT NULL AND i.quantidade_calculo<>0
     AND i.uso_kg::text NOT IN ('NaN','Infinity','-Infinity')
     AND i.quantidade_calculo::text NOT IN ('NaN','Infinity','-Infinity')
   THEN CASE WHEN i.diferenca_percentual IS NOT NULL AND i.diferenca_percentual::text NOT IN ('NaN','Infinity','-Infinity')
     THEN i.diferenca_percentual
     ELSE (i.uso_kg::numeric-i.quantidade_calculo::numeric)/nullif(i.quantidade_calculo::numeric,0)*100
   END END AS desvio
 FROM fabrica_racao.producao_formula_ordens o
 LEFT JOIN fabrica_racao.producao_formula_ingredientes i ON i.ordem_id=o.id
 WHERE ltrim(o.empresa_codigo,'0')='1' AND ltrim(o.unidade_codigo,'0')='53'
), itens AS (
 SELECT ordem_id,data_producao,count(ingrediente_id) AS ingredientes,
   count(*) FILTER (WHERE ingrediente_id IS NOT NULL AND desvio IS NULL) AS invalidos,
   coalesce(bool_or(abs(desvio)>=3),false) AS erro
 FROM desvios GROUP BY ordem_id,data_producao
), diario AS (
 SELECT data_producao,count(*) AS "totalOrders",
   count(*) FILTER (WHERE NOT erro AND ingredientes>0 AND invalidos=0) AS "approvedOrders",
   count(*) FILTER (WHERE erro) AS "rejectedOrders",
   count(*) FILTER (WHERE NOT erro AND (ingredientes=0 OR invalidos>0)) AS "unavailableOrders"
 FROM itens GROUP BY data_producao
), versao AS (
 SELECT md5(coalesce(string_agg(concat_ws('|',data_producao,"totalOrders","approvedOrders","rejectedOrders","unavailableOrders"),';' ORDER BY data_producao),'')) AS versao_dados
 FROM diario
)
SELECT 'eficiencia-mistura-diaria-v1'::text AS contrato,d.*,v.versao_dados
FROM diario d CROSS JOIN versao v;

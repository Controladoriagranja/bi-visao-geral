// PostgreSQL/PGlite local, somente dados sintéticos de teste.
import {PGlite} from '../../_tmp/producao-formula-testenv/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../backend/bi_generic/mapa_calor_diarias.py',import.meta.url),'utf8');
let parameter=0;const sql=source.split('QUERY = """')[1].split('"""')[0].replace(/%s/g,()=>`$${++parameter}`).replace(/%%/g,'%');
const db=new PGlite();
try{
 await db.exec(`CREATE SCHEMA logistica_html;CREATE TABLE logistica_html.fatos_atual(fonte text,data date,descricao text,valor numeric,oc text);
 INSERT INTO logistica_html.fatos_atual VALUES
 ('ocorrencias','2026-11-01','DIARIA MOTORISTA',100.10,'OC1'),
 ('ocorrencias','2026-11-01','diária motorista',200.20,'OC1'),
 ('ocorrencias','2026-11-02','DIÁRIA EXTRA',12045.37,'OC1'),
 ('ocorrencias','2026-11-08','DIARIAS',50,'OC2'),
 ('ocorrencias','2026-11-08','ESTORNO DIÁRIA',-10,'OC2'),
 ('ocorrencias','2026-11-09','DIARIA',70,'OC2'),
 ('ocorrencias','2026-11-10','DIARIA',1000,'OC2'),
 ('ocorrencias','2026-12-01','DIARIA',999,'OC2'),
 ('ocorrencias','2025-11-01','DIARIA',777,'OC2'),
 ('ocorrencias','2026-11-02','DESCARGA',500,'OC1'),
 ('cargas','2026-11-02','DIARIA',600,'OC1'),
 ('ocorrencias','2026-11-02',NULL,700,'OC1'),
 ('ocorrencias','2026-12-31','DIARIA',10,'OC3'),
 ('ocorrencias','2027-01-01','DIARIA',20,'OC3');`);
 const query=async(mode,start,end)=>(await db.query(sql,[mode,start,end])).rows.map(r=>({periodo:new Date(r.periodo).toISOString().slice(0,10),valor:Number(r.valor),registros:Number(r.registros)}));
 const month=await query('month','2026-11-01','2026-11-09');assert.equal(month.length,1);assert.equal(month[0].valor,12455.67);assert.equal(month[0].registros,6);
 const reference=await query('month','2026-11-01','2026-11-02');assert.equal(reference[0].valor,12345.67);assert.equal(reference[0].registros,3);
 assert.deepEqual(await query('day','2026-11-01','2026-11-02'),[{periodo:'2026-11-01',valor:300.3,registros:2},{periodo:'2026-11-02',valor:12045.37,registros:1}]);
 assert.deepEqual(await query('week','2026-11-01','2026-11-09'),[{periodo:'2026-10-26',valor:300.3,registros:2},{periodo:'2026-11-02',valor:12085.37,registros:3},{periodo:'2026-11-09',valor:70,registros:1}]);
 assert.deepEqual(await query('week','2026-12-31','2027-01-01'),[{periodo:'2026-12-28',valor:30,registros:2}]);
 assert.deepEqual(await query('day','2026-11-03','2026-11-03'),[]);
 assert.equal((await query('month','2025-11-01','2025-11-30'))[0].valor,777);
 const detailed=(await db.query("SELECT sum(valor) valor FROM logistica_html.fatos_atual WHERE fonte='ocorrencias' AND upper(descricao) SIMILAR TO '%(DIARIA|DIÁRIA)%' AND data BETWEEN '2026-11-01' AND '2026-11-09'")).rows[0];assert.equal(Number(detailed.valor),month[0].valor);
 console.log('PASS: monthly/weekly/daily SUM by occurrence date, duplicate OC launches retained, accents/case, negatives, year/week boundary, D-1 bounds, empty period, parity with report filter. Synthetic data only.');
}finally{await db.close();}
